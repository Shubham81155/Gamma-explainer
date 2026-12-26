# Credits and licences

- **Wikipedia** article text is used for answers (retrieved at build time by `voice-server/knowledge/fetch_corpus.py`), licensed
  CC BY-SA 4.0. Answers show the article title and link. The corpus is not stored in this repository.
  https://creativecommons.org/licenses/by-sa/4.0/
- **NASA** (science.nasa.gov, NSSDC Planetary Fact Sheets) text is used for answers. NASA content is generally not copyrighted;
  check https://www.nasa.gov/nasa-brand-center/images-and-media/ for the current usage rules.
- **Planet textures**: Solar System Scope (solarsystemscope.com/textures), CC BY 4.0 (verify on their site).
- **Models**: OpenAI Whisper (MIT; ONNX export by onnx-community), Piper voice en_US-lessac-medium, Xenova/all-MiniLM-L6-v2
  (Apache 2.0), Qwen2.5 1.5B via Ollama (check the model licence). Verify each licence before redistributing.

## 3D models
- `solar-system/public/models/cpu.glb`: the CPU and its board, made for this project by `solar-system/scripts/blender/build_cpu.py`. Nothing in it
  comes from elsewhere, and it copies no real product.
- `solar-system/public/models/motherboard.glb`: ATX motherboard, from the "Cozy PC Parts Kit" by grab3d.com, licensed CC0 1.0 (public domain;
  no credit required, given here anyway). Used as the real board in the CPU topic's Build mode (see `src/topics/cpu/board.js`).
