"""Piper TTS on CPU: time to synthesize, real-time factor, and create wav samples for the STT test."""
import sys, time, wave, os
sys.path.insert(0, os.path.dirname(__file__))
from common import SENTENCES
from piper import PiperVoice

voice_path = sys.argv[1] if len(sys.argv) > 1 else 'models/en_US-lessac-medium.onnx'
voice = PiperVoice.load(voice_path)
rows = []
for i, text in enumerate(SENTENCES):
    out = f'samples/s{i}.wav'
    t0 = time.perf_counter()
    first = None
    with wave.open(out, 'wb') as w:
        configured = False
        for chunk in voice.synthesize(text):
            if first is None: first = time.perf_counter() - t0
            if not configured:
                w.setnchannels(chunk.sample_channels); w.setsampwidth(chunk.sample_width); w.setframerate(chunk.sample_rate)
                configured = True
            w.writeframes(chunk.audio_int16_bytes)
    total = time.perf_counter() - t0
    with wave.open(out, 'rb') as w: dur = w.getnframes() / w.getframerate()
    rows.append((text, first, total, dur))
    print(f'first_chunk={first:.2f}s total={total:.2f}s audio={dur:.2f}s RTF={total/dur:.2f}  | {text}')
print(f'AVG first_chunk={sum(r[1] for r in rows)/len(rows):.2f}s  AVG RTF={sum(r[2]/r[3] for r in rows)/len(rows):.2f}')
