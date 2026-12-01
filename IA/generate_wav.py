import wave
import struct
import random

def generate_noise_wav(filename, duration_seconds=2, sample_rate=16000):
    num_samples = duration_seconds * sample_rate
    with wave.open(filename, 'w') as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(sample_rate)
        
        for _ in range(num_samples):
            value = random.randint(-32768, 32767)
            data = struct.pack('<h', value)
            wav_file.writeframesraw(data)

generate_noise_wav('default_speaker.wav')
print("Generated default_speaker.wav")
