from contextlib import asynccontextmanager
import asyncio
import hashlib
import os
import re
import tempfile
import unicodedata
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel

try:
    import torch
except ImportError:
    torch = None

try:
    from TTS.api import TTS
except ImportError:
    TTS = None

try:
    from faster_whisper import WhisperModel
except ImportError:
    WhisperModel = None

BASE_DIR = Path(__file__).resolve().parent
CACHE_DIR = BASE_DIR / "tts_cache"
DEFAULT_SPEAKER_WAV = BASE_DIR / "default_speaker.wav"
ALLOWED_AUDIO_EXTENSIONS = {".m4a", ".wav", ".webm", ".ogg", ".mp3", ".mp4"}

device = "cuda" if (torch is not None and torch.cuda.is_available()) else "cpu"
tts_model = None
whisper_model = None
load_errors: dict[str, str] = {}
tts_lock = asyncio.Lock()


def normalize_french_text(text: str) -> list[str]:
    """Normalize French text for accent- and punctuation-insensitive matching."""
    decomposed = unicodedata.normalize("NFD", text.lower())
    without_accents = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    cleaned = re.sub(r"[^a-z0-9\s]", " ", without_accents)
    return [token for token in cleaned.split() if len(token) > 1]


def compute_match_score(spoken_text: str, expected_text: str) -> float:
    """Compute overlap score (0.0 - 1.0) between spoken transcript and expected dialogue line."""
    expected_tokens = normalize_french_text(expected_text)
    spoken_tokens = set(normalize_french_text(spoken_text))

    if not expected_tokens:
        return 1.0 if spoken_tokens else 0.0
    if not spoken_tokens:
        return 0.0

    # Check both full-line overlap and tail-cue overlap (useful for long Moliere tirades).
    full_hits = sum(1 for token in expected_tokens if token in spoken_tokens)
    full_ratio = full_hits / len(expected_tokens)

    tail_tokens = expected_tokens[-min(8, len(expected_tokens)):]
    tail_hits = sum(1 for token in tail_tokens if token in spoken_tokens)
    tail_ratio = tail_hits / len(tail_tokens)

    return round(max(full_ratio, tail_ratio), 3)


def build_cache_path(text: str, language: str, speaker_path: Path) -> Path:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256(f"{language}|{speaker_path.name}|{text.strip()}".encode("utf-8")).hexdigest()
    return CACHE_DIR / f"{digest}.wav"


def _load_models_sync() -> None:
    global tts_model, whisper_model

    if os.environ.get("DIDASCALY_SKIP_MODEL_LOAD") == "1":
        return

    if TTS is not None:
        try:
            print(f"[IA] Loading XTTS-v2 model on {device}...")
            os.environ["COQUI_TOS_AGREED"] = "1"
            tts_model = TTS("tts_models/multilingual/multi-dataset/xtts_v2").to(device)
            print("[IA] XTTS-v2 loaded successfully.")
        except Exception as exc:
            load_errors["tts"] = str(exc)
            print(f"[IA] Failed to load XTTS-v2: {exc}")
    else:
        load_errors["tts"] = "TTS library not installed"

    if WhisperModel is not None:
        try:
            print(f"[IA] Loading faster-whisper model on {device}...")
            compute_type = "float16" if device == "cuda" else "int8"
            whisper_model = WhisperModel("base", device=device, compute_type=compute_type)
            print("[IA] faster-whisper loaded successfully.")
        except Exception as exc:
            load_errors["stt"] = str(exc)
            print(f"[IA] Failed to load faster-whisper: {exc}")
    else:
        load_errors["stt"] = "faster-whisper library not installed"


def _transcribe_sync(audio_path: str, language: str) -> str:
    """Run Whisper transcription and materialize the lazy generator inside a worker thread."""
    segments, _info = whisper_model.transcribe(audio_path, beam_size=5, language=language)
    return " ".join(segment.text.strip() for segment in segments if segment.text).strip()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    # Load models in background thread so /health is immediately reachable on startup.
    loader_task = asyncio.create_task(asyncio.to_thread(_load_models_sync))
    try:
        yield
    finally:
        if not loader_task.done():
            loader_task.cancel()


app = FastAPI(title="Didascaly IA Service (XTTS-v2 & Whisper)", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class TTSRequest(BaseModel):
    text: str
    language: str = "fr"


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "device": device,
        "tts_ready": tts_model is not None,
        "stt_ready": whisper_model is not None,
        "speaker_available": DEFAULT_SPEAKER_WAV.exists(),
        "errors": load_errors,
    }


@app.post("/synthesize")
async def synthesize_post(request: TTSRequest):
    return await process_synthesize(request.text, request.language)


@app.get("/synthesize")
async def synthesize_get(text: str, language: str = "fr"):
    return await process_synthesize(text, language)


async def process_synthesize(text: str, language: str):
    cleaned_text = text.strip()
    if not cleaned_text:
        raise HTTPException(status_code=400, detail="Text cannot be empty")

    if tts_model is None:
        raise HTTPException(status_code=503, detail="TTS model is not ready yet")

    if not DEFAULT_SPEAKER_WAV.exists():
        raise HTTPException(status_code=500, detail=f"Speaker reference {DEFAULT_SPEAKER_WAV.name} not found")

    cached_wav = build_cache_path(cleaned_text, language, DEFAULT_SPEAKER_WAV)

    # Return cached audio immediately if this dialogue line was already synthesized.
    if cached_wav.exists() and cached_wav.stat().st_size > 0:
        return FileResponse(path=str(cached_wav), media_type="audio/wav", filename="speech.wav")

    temp_path: Optional[str] = None
    try:
        async with tts_lock:
            # Re-check cache after acquiring lock in case another client just generated this line.
            if cached_wav.exists() and cached_wav.stat().st_size > 0:
                return FileResponse(path=str(cached_wav), media_type="audio/wav", filename="speech.wav")

            fd, temp_path = tempfile.mkstemp(suffix=".wav", dir=str(CACHE_DIR))
            os.close(fd)

            await asyncio.to_thread(
                tts_model.tts_to_file,
                text=cleaned_text,
                speaker_wav=str(DEFAULT_SPEAKER_WAV),
                language=language,
                file_path=temp_path,
            )

            os.replace(temp_path, cached_wav)
            temp_path = None

        return FileResponse(path=str(cached_wav), media_type="audio/wav", filename="speech.wav")
    except HTTPException:
        raise
    except Exception as exc:
        print(f"[IA] Error generating TTS: {exc}")
        if temp_path and os.path.exists(temp_path):
            os.remove(temp_path)
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/transcribe")
async def transcribe_audio(
    file: UploadFile = File(...),
    language: str = Form("fr"),
    expected_text: Optional[str] = Form(None),
):
    if whisper_model is None:
        raise HTTPException(status_code=503, detail="Whisper model is not ready yet")

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded audio file is empty")

    original_ext = Path(file.filename or "recording.m4a").suffix.lower()
    safe_ext = original_ext if original_ext in ALLOWED_AUDIO_EXTENSIONS else ".m4a"

    temp_path: Optional[str] = None
    try:
        fd, temp_path = tempfile.mkstemp(suffix=safe_ext)
        os.close(fd)

        with open(temp_path, "wb") as buffer:
            buffer.write(raw_bytes)

        text = await asyncio.to_thread(_transcribe_sync, temp_path, language)

        response: dict[str, object] = {"text": text}
        if expected_text:
            score = compute_match_score(text, expected_text)
            response["match_score"] = score
            response["matched"] = score >= 0.35 or len(text.split()) >= 2

        return response
    except HTTPException:
        raise
    except Exception as exc:
        print(f"[IA] Error transcribing audio: {exc}")
        raise HTTPException(status_code=500, detail=str(exc))
    finally:
        if temp_path and os.path.exists(temp_path):
            os.remove(temp_path)
