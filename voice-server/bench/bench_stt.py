"""faster-whisper on CPU (int8): speed and word error rate on the TTS-generated samples.
NOTE: synthetic speech is easier than real voices; real accuracy needs real mic recordings."""
import sys, time, os
sys.path.insert(0, os.path.dirname(__file__))
from common import SENTENCES, read_wav_16k, wer
from faster_whisper import WhisperModel

for size in (sys.argv[1:] or ['tiny.en', 'base.en', 'small.en']):
    t0 = time.perf_counter()
    m = WhisperModel(size, device='cpu', compute_type='int8', cpu_threads=4)
    load = time.perf_counter() - t0
    errs, rtfs = [], []
    for i, ref in enumerate(SENTENCES):
        a, dur = read_wav_16k(f'samples/s{i}.wav')
        t0 = time.perf_counter()
        segs, _ = m.transcribe(a, language='en', beam_size=1, vad_filter=False)
        hyp = ' '.join(s.text.strip() for s in segs)
        el = time.perf_counter() - t0
        errs.append(wer(ref, hyp)); rtfs.append(el / dur)
    print(f'{size:9s} load={load:.1f}s  avg_RTF={sum(rtfs)/len(rtfs):.2f}  avg_WER={sum(errs)/len(errs):.2%}')
