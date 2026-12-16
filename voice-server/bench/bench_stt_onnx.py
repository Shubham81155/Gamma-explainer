"""onnxruntime Whisper: WER and speed on the Piper-generated samples (same set as bench_stt.py)."""
import sys, os, time
HERE = os.path.dirname(__file__); sys.path.insert(0, HERE); sys.path.insert(0, os.path.join(HERE, '..'))
from common import SENTENCES, read_wav_16k, wer   # note: common stubs PyAV; irrelevant here
from stt_onnx import WhisperOnnx

PROMPT = "Solar System. Sun, Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, Neptune. Moon, orbit, rotation."
t0 = time.perf_counter(); m = WhisperOnnx(sys.argv[1] if len(sys.argv) > 1 else 'models/whisper-base.en'); print(f'load {time.perf_counter()-t0:.1f}s')
m.transcribe_array(read_wav_16k('samples/s0.wav')[0])  # warm-up
for label, prompt in (('no prompt', ''), ('with prompt', PROMPT)):
    errs, rtfs = [], []
    for i, ref in enumerate(SENTENCES):
        a, dur = read_wav_16k(f'samples/s{i}.wav')
        t0 = time.perf_counter(); hyp = m.transcribe_array(a, prompt); el = time.perf_counter() - t0
        errs.append(wer(ref, hyp)); rtfs.append(el / dur)
        print(f'  [{label}] {el:.2f}s ({dur:.1f}s audio) WER={errs[-1]:.0%}  {hyp!r}')
    print(f'{label:12s} avg_RTF={sum(rtfs)/len(rtfs):.2f} avg_WER={sum(errs)/len(errs):.1%}')
