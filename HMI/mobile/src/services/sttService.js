import { Platform } from 'react-native';
import { Audio } from 'expo-av';

export async function startAudioRecording() {
  const permission = await Audio.requestPermissionsAsync();
  if (permission.status !== 'granted') {
    throw new Error("Permission microphone refusée.");
  }

  await Audio.setAudioModeAsync({
    allowsRecordingIOS: true,
    playsInSilentModeIOS: true,
  });

  const { recording } = await Audio.Recording.createAsync(
    Audio.RecordingOptionsPresets.HIGH_QUALITY
  );

  return recording;
}

export async function stopAndTranscribeRecording({ recording, sttUrl, expectedText }) {
  if (!recording) {
    return null;
  }

  await recording.stopAndUnloadAsync();
  const uri = recording.getURI();

  if (!uri) {
    throw new Error("Enregistrement audio introuvable.");
  }

  const formData = new FormData();

  if (Platform.OS === 'web') {
    const audioResponse = await fetch(uri);
    const audioBlob = await audioResponse.blob();
    const extension = audioBlob.type.includes('wav')
      ? 'wav'
      : audioBlob.type.includes('ogg')
        ? 'ogg'
        : 'webm';
    formData.append('file', audioBlob, `recording.${extension}`);
  } else {
    formData.append('file', {
      uri,
      name: 'recording.m4a',
      type: 'audio/m4a',
    });
  }

  formData.append('language', 'fr');
  if (expectedText) {
    formData.append('expected_text', expectedText);
  }

  // Note: Never manually set 'Content-Type: multipart/form-data' so fetch includes the proper boundary.
  const response = await fetch(sttUrl, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Service STT indisponible (HTTP ${response.status})${detail ? `: ${detail}` : ''}`);
  }

  return response.json();
}
