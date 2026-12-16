# Aether voice server

Local voice backend for the solar-system explainer. Nothing leaves this machine.

    mic audio -> STT (Whisper on onnxruntime) -> scripted lesson rules -> (fallback) local LLM via Ollama -> TTS (Piper) -> browser

- `lesson.py`  rules that answer from `solar-system/src/data/solar-system.json` (commands, moons/year/day/distance,
  "which planet has the shortest day", "tell me about X", fact lookup). No LLM involved, so first audio in ~0.1-0.5 s.
- `server.py`  WebSocket server on `ws://127.0.0.1:8765` (see the protocol in its docstring). Only whitelisted actions are sent.
- LLM fallback (qwen2.5:1.5b by default) is used only when no rule matches; ~3 s to first audio.

## Run
    python -m venv .venv
    .venv\Scripts\python.exe -m pip install -r requirements.txt
    .venv\Scripts\python.exe download_models.py     # Piper voice + Whisper ONNX
    # Ollama running with the model pulled:  ollama pull qwen2.5:1.5b
    .venv\Scripts\python.exe server.py
    # then, in ../solar-system:  npm run dev

Env vars: AETHER_STT (default base.en), AETHER_VOICE, AETHER_LLM, AETHER_PORT, OLLAMA_HOST.

## Tests
    .venv\Scripts\python.exe -I tests/test_lesson.py   # rule routing, no models needed
    .venv\Scripts\python.exe -I tests/e2e.py           # needs the server running

## Speech recognition engine
`stt_onnx.py` runs Whisper (base.en, int8) with onnxruntime only: numpy log-mel features, greedy decoding with the merged
decoder's KV cache, and `tokenizers` for text. ~0.25x real time on this CPU. It replaced faster-whisper because Windows Smart
App Control blocks ctranslate2's native DLL here (and earlier PyAV). Engine order at startup: onnx -> faster-whisper (if it
loads) -> none (typed input only; the browser then disables the Talk button). Do not work around Smart App Control.
Set `AETHER_STT_ENGINE=faster-whisper` to force the old engine.
