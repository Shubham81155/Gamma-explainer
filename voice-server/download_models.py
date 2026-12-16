"""Download the models the voice server needs (skips files that already exist).
Piper voice (~63 MB) and Whisper base.en ONNX int8 (~80 MB). Ollama's LLM is pulled separately: ollama pull qwen2.5:1.5b"""
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
PIPER = "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/"
WHISPER = "https://huggingface.co/onnx-community/whisper-base.en/resolve/main/"
MINILM = "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/main/"
FILES = (
    [(PIPER + f, HERE / "models" / f) for f in ("en_US-lessac-medium.onnx", "en_US-lessac-medium.onnx.json")]
    + [(WHISPER + f, HERE / "models" / "whisper-base.en" / f) for f in (
        "config.json", "generation_config.json", "preprocessor_config.json", "tokenizer.json", "added_tokens.json",
        "onnx/encoder_model_int8.onnx", "onnx/decoder_model_merged_int8.onnx")]
    + [(MINILM + f, HERE / "models" / "minilm" / f) for f in ("tokenizer.json", "config.json", "onnx/model_int8.onnx")]
)
for url, dest in FILES:
    if dest.exists() and dest.stat().st_size > 0:
        print("have", dest.relative_to(HERE)); continue
    dest.parent.mkdir(parents=True, exist_ok=True)
    print("downloading", dest.relative_to(HERE), "...")
    urllib.request.urlretrieve(url, dest)
print("done")
