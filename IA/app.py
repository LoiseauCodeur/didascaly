from fastapi import FastAPI, HTTPException, BackgroundTasks, UploadFile, File
from faster_whisper import WhisperModel
from fastapi.responses import FileResponse
from pydantic import BaseModel
import os
import torch
from TTS.api import TTS
import tempfile
import sys
import asyncio

app = FastAPI(title="Didascaly TTS Service")

# Determine device
device = "cuda" if torch.cuda.is_available() else "cpu"
tts_model = None
whisper_model = None

@app.on_event("startup")
def load_model():
    global tts_model, whisper_model
    print(f"Loading XTTS-v2 model on {device}...")
    try:
        # For simplicity, we agree to EULA by default in a local MVP. 
        # In production, make sure you comply with Coqui Public Model License.
        os.environ["COQUI_TOS_AGREED"] = "1"
        tts_model = TTS("tts_models/multilingual/multi-dataset/xtts_v2").to(device)
        print("TTS Model loaded successfully!")
        
        print(f"Loading Whisper model on {device}...")
        compute_type = "float16" if device == "cuda" else "int8"
        whisper_model = WhisperModel("base", device=device, compute_type=compute_type)
        print("Whisper model loaded successfully!")
    except Exception as e:
        print(f"Failed to load model: {e}")

class TTSRequest(BaseModel):
    text: str
    language: str = "fr"

@app.post("/synthesize")
async def synthesize_post(request: TTSRequest, background_tasks: BackgroundTasks):
    return await process_synthesize(request.text, request.language, background_tasks)

@app.get("/synthesize")
async def synthesize_get(text: str, background_tasks: BackgroundTasks, language: str = "fr"):
    return await process_synthesize(text, language, background_tasks)

async def process_synthesize(text: str, language: str, background_tasks: BackgroundTasks):
    global tts_model
    if not tts_model:
        raise HTTPException(status_code=500, detail="Model is not loaded")
        
    if not text:
        raise HTTPException(status_code=400, detail="Text cannot be empty")
        
    speaker_wav = "default_speaker.wav"
    if not os.path.exists(speaker_wav):
        raise HTTPException(status_code=500, detail=f"Speaker reference {speaker_wav} not found")

    try:
        # Generate temporary file path
        fd, temp_path = tempfile.mkstemp(suffix=".wav")
        os.close(fd)
        
        # XTTS-v2 requires speaker_wav and language
        # We run the TTS in a thread to avoid blocking the asyncio event loop
        await asyncio.to_thread(
            tts_model.tts_to_file,
            text=text,
            speaker_wav=speaker_wav,
            language=language,
            file_path=temp_path
        )
        
        background_tasks.add_task(os.remove, temp_path)
        
        return FileResponse(
            path=temp_path, 
            media_type="audio/wav", 
            filename="speech.wav"
        )
    except Exception as e:
        print(f"Error generating TTS: {e}")
        if 'temp_path' in locals() and os.path.exists(temp_path):
            os.remove(temp_path)
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/transcribe")
async def transcribe_audio(file: UploadFile = File(...)):
    global whisper_model
    if not whisper_model:
        raise HTTPException(status_code=500, detail="Whisper model is not loaded")
        
    try:
        fd, temp_path = tempfile.mkstemp(suffix=".m4a")
        os.close(fd)
        
        with open(temp_path, "wb") as buffer:
            buffer.write(await file.read())
            
        segments, info = await asyncio.to_thread(
            whisper_model.transcribe, temp_path, beam_size=5, language="fr"
        )
        
        text = " ".join([segment.text for segment in segments])
        
        os.remove(temp_path)
        
        return {"text": text.strip()}
    except Exception as e:
        print(f"Error transcribing audio: {e}")
        if 'temp_path' in locals() and os.path.exists(temp_path):
            os.remove(temp_path)
        raise HTTPException(status_code=500, detail=str(e))
