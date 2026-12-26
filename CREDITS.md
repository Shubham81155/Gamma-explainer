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

## Space maps (`solar-system/public/space`)
Made by `solar-system/scripts/blender/build_space.py` from public NASA and USGS data (credit asked for, no endorsement implied):
- Earth's clouds: NOAA-20 VIIRS true-colour picture of 22 September 2024; city lights: Black Marble 2016. Both from NASA GIBS / ESDIS.
- Moon relief: LRO LOLA heights, CGI Moon Kit, NASA's Scientific Visualization Studio.
- Mars relief: MGS MOLA heights (MEGDR), NASA PDS Geosciences Node.
- Mercury relief: MESSENGER global height model, NASA / USGS Astrogeology Science Center.
- Milky Way: Deep Star Maps 2020, NASA/Goddard Space Flight Center Scientific Visualization Studio; Gaia DR2: ESA/Gaia/DPAC.
- Stars: Bright Star Catalogue, 5th edition (Hoffleit and Warren 1991), from NASA HEASARC.
- Asteroids: sculpted for this project; not real asteroids.
