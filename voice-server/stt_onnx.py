"""Whisper speech-to-text on onnxruntime only (no ctranslate2 / PyAV / torch).

Why: on this machine Windows Smart App Control blocks ctranslate2's native DLL, while onnxruntime (Microsoft-signed)
loads fine. This module re-implements the small amount of glue Whisper needs:
  1. log-mel features (numpy, same math as Hugging Face's WhisperFeatureExtractor),
  2. greedy decoding with the merged decoder's KV cache,
  3. detokenisation via the `tokenizers` package.
Model files: models/whisper-<size>/ (onnx-community exports; int8 encoder + merged decoder).
English-only models (base.en, tiny.en) are supported; they use the fixed prompt <|sot|><|notimestamps|>.
"""
import json
import math
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

SR, N_FFT, HOP, N_MELS, CHUNK_S = 16000, 400, 160, 80, 30
N_SAMPLES = SR * CHUNK_S


def _hz_to_mel(f):  # Slaney scale
    f = np.asarray(f, dtype=np.float64)
    logstep = 27.0 / math.log(6.4)
    return np.where(f >= 1000.0, 15.0 + np.log(np.maximum(f, 1e-9) / 1000.0) * logstep, 3.0 * f / 200.0)


def _mel_to_hz(m):
    m = np.asarray(m, dtype=np.float64)
    logstep = math.log(6.4) / 27.0
    return np.where(m >= 15.0, 1000.0 * np.exp(logstep * (m - 15.0)), 200.0 * m / 3.0)


def mel_filters(n_freq=N_FFT // 2 + 1, n_mels=N_MELS, sr=SR):
    fft_freqs = np.linspace(0, sr / 2, n_freq)
    pts = _mel_to_hz(np.linspace(_hz_to_mel(0.0), _hz_to_mel(sr / 2), n_mels + 2))
    diff = np.diff(pts)
    slopes = pts[None, :] - fft_freqs[:, None]
    down = -slopes[:, :-2] / diff[:-1]
    up = slopes[:, 2:] / diff[1:]
    fb = np.maximum(0.0, np.minimum(down, up))
    fb *= (2.0 / (pts[2:n_mels + 2] - pts[:n_mels]))[None, :]  # slaney norm
    return fb.astype(np.float32)  # (n_freq, n_mels)


_FB = mel_filters()
_WIN = np.hanning(N_FFT + 1)[:-1].astype(np.float32)  # periodic Hann


def log_mel(audio: np.ndarray) -> np.ndarray:
    """audio: float32 mono 16 kHz in [-1, 1]. Returns (1, 80, 3000) float32."""
    audio = audio[:N_SAMPLES]
    audio = np.pad(audio, (0, N_SAMPLES - len(audio)))
    padded = np.pad(audio, (N_FFT // 2, N_FFT // 2), mode="reflect")
    n_frames = 1 + (len(padded) - N_FFT) // HOP
    idx = np.arange(N_FFT)[None, :] + HOP * np.arange(n_frames)[:, None]
    spec = np.fft.rfft(padded[idx] * _WIN, axis=1)                  # (frames, 201)
    mag = (spec.real ** 2 + spec.imag ** 2)[:-1].T                   # drop last frame -> (201, 3000)
    mel = _FB.T @ mag                                                # (80, 3000)
    log_spec = np.log10(np.maximum(mel, 1e-10))
    log_spec = np.maximum(log_spec, log_spec.max() - 8.0)
    return ((log_spec + 4.0) / 4.0).astype(np.float32)[None]


class WhisperOnnx:
    def __init__(self, model_dir, threads=4, encoder="encoder_model_int8.onnx", decoder="decoder_model_merged_int8.onnx"):
        d = Path(model_dir)
        so = ort.SessionOptions()
        so.intra_op_num_threads = threads
        so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        prov = ["CPUExecutionProvider"]
        self.enc = ort.InferenceSession(str(d / "onnx" / encoder), so, providers=prov)
        self.dec = ort.InferenceSession(str(d / "onnx" / decoder), so, providers=prov)
        self.tok = Tokenizer.from_file(str(d / "tokenizer.json"))
        cfg = json.loads((d / "config.json").read_text())
        gen = json.loads((d / "generation_config.json").read_text())
        self.layers = cfg["decoder_layers"]
        self.heads = cfg["decoder_attention_heads"]
        self.head_dim = cfg["d_model"] // self.heads
        self.sot = gen["decoder_start_token_id"]
        self.eos = gen["eos_token_id"]
        self.no_ts = gen["no_timestamps_token_id"]
        self.prev = gen.get("prev_sot_token_id", 50360)
        self.max_new = 120
        self.suppress = np.array(sorted(set(gen.get("suppress_tokens", []))), dtype=np.int64)
        self.begin_suppress = np.array(gen.get("begin_suppress_tokens", []), dtype=np.int64)
        self.n_vocab = self.dec.get_outputs()[0].shape[-1]
        self.past_names = [i.name for i in self.dec.get_inputs() if i.name.startswith("past_key_values")]
        self.present_names = [o.name for o in self.dec.get_outputs() if o.name.startswith("present")]

    def _prompt_ids(self, prompt):
        ids = [self.sot, self.no_ts]
        if prompt:
            p = self.tok.encode(" " + prompt.strip(), add_special_tokens=False).ids[-120:]
            ids = [self.prev] + p + ids
        return ids

    def transcribe(self, pcm16: bytes, prompt: str = "") -> str:
        audio = np.frombuffer(pcm16, dtype=np.int16).astype(np.float32) / 32768.0
        return self.transcribe_array(audio, prompt)

    def transcribe_array(self, audio: np.ndarray, prompt: str = "") -> str:
        hidden = self.enc.run(None, {"input_features": log_mel(audio)})[0]
        prompt_ids = self._prompt_ids(prompt)
        tokens, out = list(prompt_ids), []
        empty = np.zeros((1, self.heads, 0, self.head_dim), np.float32)
        past = {n: empty for n in self.past_names}
        enc_past = {}
        use_cache = False
        ids = np.array([prompt_ids], dtype=np.int64)
        for step in range(self.max_new):
            feed = {"input_ids": ids, "encoder_hidden_states": hidden, "use_cache_branch": np.array([use_cache])}
            feed.update(past)
            res = self.dec.run(None, feed)
            logits = res[0][0, -1].astype(np.float32)
            logits[self.suppress] = -np.inf
            logits[self.eos + 1:] = -np.inf             # special + timestamp tokens (we decode without timestamps)
            if step == 0:
                logits[self.begin_suppress] = -np.inf
            nxt = int(np.argmax(logits))
            if nxt == self.eos:
                break
            out.append(nxt)
            # update the KV cache: decoder keys/values change every step; encoder ones are fixed after step 0
            for name, arr in zip(self.present_names, res[1:]):
                pname = name.replace("present", "past_key_values")
                if ".encoder." in name:
                    if not use_cache:
                        enc_past[pname] = arr
                    past[pname] = enc_past[pname]
                else:
                    past[pname] = arr
            use_cache = True
            ids = np.array([[nxt]], dtype=np.int64)
        return self.tok.decode(out, skip_special_tokens=True).strip()
