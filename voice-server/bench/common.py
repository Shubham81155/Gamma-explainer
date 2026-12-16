"""Shared helpers. Stubs PyAV: Windows Application Control blocks its DLL on this machine,
and faster-whisper only needs it to decode audio FILES. We pass numpy arrays instead."""
import sys, types, time, json
if 'av' not in sys.modules:
    sys.modules['av'] = types.ModuleType('av')

import numpy as np
import wave

def read_wav_16k(path):
    """Read a mono PCM16 wav and return float32 samples at 16 kHz (simple linear resample)."""
    with wave.open(path, 'rb') as w:
        sr, n, ch = w.getframerate(), w.getnframes(), w.getnchannels()
        a = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32) / 32768.0
    if ch > 1: a = a.reshape(-1, ch).mean(axis=1)
    if sr != 16000:
        t = np.linspace(0, len(a) - 1, int(len(a) * 16000 / sr))
        a = np.interp(t, np.arange(len(a)), a).astype(np.float32)
    return a, len(a) / 16000

def wer(ref, hyp):
    import re
    norm = lambda s: re.sub(r"[^\w\s]", "", s.lower()).split()
    r, h = norm(ref), norm(hyp)
    d = list(range(len(h) + 1))
    for i in range(1, len(r) + 1):
        prev, d[0] = d[0], i
        for j in range(1, len(h) + 1):
            cur = d[j]
            d[j] = min(d[j] + 1, d[j - 1] + 1, prev + (r[i - 1] != h[j - 1]))
            prev = cur
    return d[len(h)] / max(1, len(r))

SENTENCES = [
    "Explain how the heart pumps blood.",
    "Which planet has the shortest day in the solar system?",
    "Show me Saturn and tell me about its rings.",
    "Why does Venus spin backwards compared to Earth?",
    "How long does Neptune take to orbit the Sun?",
]
