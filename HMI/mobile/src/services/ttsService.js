import { Platform } from 'react-native';
import { Audio } from 'expo-av';

function speakWithWebSpeech(text, signal) {
  return new Promise((resolve) => {
    if (
      Platform.OS !== 'web' ||
      typeof window === 'undefined' ||
      !('speechSynthesis' in window)
    ) {
      resolve({ completed: false, engine: 'unavailable' });
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const utterance = new window.SpeechSynthesisUtterance(text);
      utterance.lang = 'fr-FR';
      utterance.rate = 0.98;

      const voices = window.speechSynthesis.getVoices();
      const frenchVoice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('fr'));
      if (frenchVoice) {
        utterance.voice = frenchVoice;
      }

      let settled = false;
      const finish = (completed) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', onAbort);
        resolve({ completed, engine: 'web-speech' });
      };

      const onAbort = () => {
        window.speechSynthesis.cancel();
        finish(false);
      };

      if (signal?.aborted) {
        finish(false);
        return;
      }

      signal?.addEventListener('abort', onAbort, { once: true });
      utterance.onend = () => finish(true);
      utterance.onerror = () => finish(false);

      window.speechSynthesis.speak(utterance);
    } catch {
      resolve({ completed: false, engine: 'unavailable' });
    }
  });
}

async function playXttsOnWeb(ttsUrl, signal) {
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => timeoutController.abort(), 15000);

  const forwardAbort = () => timeoutController.abort();
  signal?.addEventListener('abort', forwardAbort, { once: true });

  let objectUrl = null;
  let audioElement = null;

  try {
    const response = await fetch(ttsUrl, { signal: timeoutController.signal });
    if (!response.ok) {
      throw new Error(`XTTS HTTP ${response.status}`);
    }

    const blob = await response.blob();
    if (signal?.aborted) {
      return { completed: false, engine: 'xtts' };
    }

    objectUrl = URL.createObjectURL(blob);
    audioElement = new window.Audio(objectUrl);

    return await new Promise((resolve) => {
      let settled = false;
      const cleanupAndResolve = (completed) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', onAbort);
        if (audioElement) {
          audioElement.pause();
          audioElement.src = '';
        }
        if (objectUrl) {
          URL.revokeObjectURL(objectUrl);
        }
        resolve({ completed, engine: 'xtts' });
      };

      const onAbort = () => cleanupAndResolve(false);
      if (signal?.aborted) {
        cleanupAndResolve(false);
        return;
      }

      signal?.addEventListener('abort', onAbort, { once: true });
      audioElement.onended = () => cleanupAndResolve(true);
      audioElement.onerror = () => cleanupAndResolve(false);

      audioElement.play().catch(() => cleanupAndResolve(false));
    });
  } finally {
    clearTimeout(timeoutId);
    signal?.removeEventListener('abort', forwardAbort);
  }
}

async function playXttsOnNative(ttsUrl, signal) {
  let sound = null;
  let settled = false;

  return new Promise(async (resolve) => {
    const cleanupAndResolve = async (completed) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      if (sound) {
        try {
          await sound.unloadAsync();
        } catch {
          // Ignore unload errors on already released audio handles.
        }
      }
      resolve({ completed, engine: 'xtts' });
    };

    const onAbort = () => {
      cleanupAndResolve(false);
    };

    if (signal?.aborted) {
      cleanupAndResolve(false);
      return;
    }

    signal?.addEventListener('abort', onAbort, { once: true });

    try {
      const created = await Audio.Sound.createAsync(
        { uri: ttsUrl },
        { shouldPlay: true }
      );
      sound = created.sound;

      if (signal?.aborted) {
        cleanupAndResolve(false);
        return;
      }

      sound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded && status.didJustFinish) {
          cleanupAndResolve(true);
        }
      });
    } catch {
      cleanupAndResolve(false);
    }
  });
}

/**
 * Plays a bot dialogue line via XTTS-v2 when available, falling back cleanly
 * to Web Speech API on browsers instead of infinitely fast-forwarding the script.
 */
export async function playBotDialogue({ text, ttsBaseUrl, iaReady, signal, onEngineSelected }) {
  if (!text || signal?.aborted) {
    return { completed: false, engine: 'none' };
  }

  const encoded = encodeURIComponent(text);
  const fullUrl = `${ttsBaseUrl}?text=${encoded}&language=fr`;

  if (iaReady) {
    try {
      onEngineSelected?.('xtts');
      const result = Platform.OS === 'web'
        ? await playXttsOnWeb(fullUrl, signal)
        : await playXttsOnNative(fullUrl, signal);

      if (result.completed || signal?.aborted) {
        return result;
      }
    } catch {
      if (signal?.aborted) {
        return { completed: false, engine: 'xtts' };
      }
    }
  }

  if (Platform.OS === 'web') {
    onEngineSelected?.('web-speech');
    return speakWithWebSpeech(text, signal);
  }

  onEngineSelected?.('unavailable');
  return { completed: false, engine: 'unavailable' };
}
