# Gamma voice server

Local voice backend for the solar-system explainer. Nothing leaves this machine.

    mic audio -> STT (Whisper on onnxruntime) -> scripted lesson rules -> (fallback) local LLM via Ollama -> TTS (Piper) -> browser

- `topics/`  one module per topic (`solar_system.py`, `cpu.py`) plus `base.py` (the `Topic` definition) and `__init__.py` (registry:
  `get(id)`, `find_body(id)`, `register(topic)`). A topic carries its lesson data and its own wording, attribute questions and
  superlatives. The browser sends `"topic": "<id>"` with each voice message (`utterance.end` and `text`); missing, unknown or
  non-string means `solar-system`. Actions are validated against the active topic's ids, and speed/pause/play only exist for
  topics with time controls. Knowledge-base retrieval (below) is solar-system only.
  Navigation: the browser sends `"topic": "home"` while it shows the landing. "open the solar system", "take me to ...", or a
  bare topic name answers with a `topic` action (`{"id": "solar-system"}`); "main menu" / "start screen" / "back to the start"
  answers with `{"id": "home"}`. Topics listed in `topics.COMING_SOON` (empty now) get a spoken "isn't
  ready yet" and no action.
  A topic may add its own commands through `Topic.rules` and `Topic.actions` (the CPU does: layer, isolate, animate and tempo). `topic` ids are
  validated: only `home` or a registered topic.
- `lesson.py`  rules that answer from the active topic's data (default: `solar-system/src/data/solar-system.json`) (commands, moons/year/day/distance,
  "which planet has the shortest day", "tell me about X", fact lookup). No LLM involved, so first audio in ~0.1-0.5 s.
- `server.py`  WebSocket server on `ws://127.0.0.1:8765` (see the protocol in its docstring). Only whitelisted actions are sent.
- LLM fallback (qwen2.5:1.5b by default) is used only when no rule matches; ~3 s to first audio.

## Comparing, variety and simpler explanations (`explain.py`)
- "How is cache different from RAM?", "Mars vs Earth", "compare the ALU and the Sun": both parts are found in any topic and each gets its
  lesson line, then the local model adds ONE contrast sentence that must pass the same grounding check as knowledge-base answers.
- Asking "tell me about X" again gives a different opener and a rotating pair of facts; the first time is always the full lesson.
- "Explain that simpler" / "like I'm five" rewrites the last answer in plain words (a looser check: no invented numbers, short, related);
  if the model is offline or strays, Gamma says the part's one-line summary. "Say that again" repeats the last answer exactly.

## Run
    python -m venv .venv
    .venv\Scripts\python.exe -m pip install -r requirements.txt
    .venv\Scripts\python.exe download_models.py     # Piper voice + Whisper ONNX
    # Ollama running with the model pulled:  ollama pull qwen2.5:1.5b
    .venv\Scripts\python.exe server.py
    # then, in ../solar-system:  npm run dev

Env vars: GAMMA_STT (default base.en), GAMMA_VOICE, GAMMA_LLM, GAMMA_PORT, OLLAMA_HOST.

## Knowledge base (NASA + Wikipedia)
Questions no scripted rule answers are looked up in a local passage index, and the LLM rephrases ONLY the retrieved passages
(`server.py: kb_answer`). Numbers and most content words in the reply must appear in the passages, otherwise the best passage
is read out instead. No match above the similarity threshold gives "I'm not sure". Sources are shown under the orb.

    .venv\Scripts\python.exe knowledge/fetch_corpus.py   # Wikipedia + NASA pages -> data/passages.json (~1,100 passages)
    .venv\Scripts\python.exe knowledge/build_index.py    # MiniLM int8 embeddings -> data/embeddings.npy (~10 s)
    .venv\Scripts\python.exe -I tests/test_retrieval.py  # retrieval quality
    .venv\Scripts\python.exe -I tests/e2e_kb.py          # needs the server running

`data/` is not committed: the corpus contains Wikipedia text (CC BY-SA 4.0), so each machine regenerates it. See ../CREDITS.md.
Latency: about 3-4.5 s to first audio for retrieved answers on this CPU (scripted answers: under 0.5 s).

## Tests
    .venv\Scripts\python.exe -I tests/test_lesson_rules.py   # pins the solar-system rule answers (asserts), no models needed
    .venv\Scripts\python.exe -I tests/test_cpu.py            # CPU parts, layers, animation commands, phrase collisions
    .venv\Scripts\python.exe -I tests/test_topics.py         # topic registry and topic-aware rules/actions
    .venv\Scripts\python.exe -I tests/test_topic_routing.py  # per-topic LLM intent prompt, memory name lookups
    .venv\Scripts\python.exe -I tests/test_navigation.py     # open a topic, coming-soon topics, back to the landing
    .venv\Scripts\python.exe -I tests/test_lesson.py   # rule routing printout, no models needed
    .venv\Scripts\python.exe -I tests/e2e.py           # needs the server running

## Speech recognition engine
`stt_onnx.py` runs Whisper (base.en, int8) with onnxruntime only: numpy log-mel features, greedy decoding with the merged
decoder's KV cache, and `tokenizers` for text. ~0.25x real time on this CPU. It replaced faster-whisper because Windows Smart
App Control blocks ctranslate2's native DLL here (and earlier PyAV). Engine order at startup: onnx -> faster-whisper (if it
loads) -> none (no speech input; the browser then disables the Talk button). Do not work around Smart App Control.
Set `GAMMA_STT_ENGINE=faster-whisper` to force the old engine.

## Memory (one profile)
`memory.py` keeps a local SQLite file (`data/memory.db`, gitignored; set `GAMMA_MEMORY=off` to disable or to a path to move it).
It stores the knowledge passages already spoken and the questions asked, so "tell me more" continues across visits and
Gamma greets you with the last topic. Voice commands: "what do you remember about me", "forget everything" (then say
"yes forget everything" to confirm), "stop remembering" / "start remembering". Tests: `tests/test_memory.py` (unit) and
`tests/e2e_memory.py` (needs a scratch server: `GAMMA_PORT=8799 GAMMA_MEMORY=<temp>\m.db python server.py`).
