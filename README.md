# Gamma: a 3D explainer you can talk to

An interactive 3D teaching app with a local voice guide called **Gamma**. You open it, see only Gamma, and ask for a topic
by voice or with a button. The topics are the **Solar System** and the **CPU**.
Everything runs on your own machine: speech recognition, the language model and the voice all stay local.

![The CPU topic running an instruction, with the die exposed and every part labelled](docs/screenshots/cpu-instruction.webp)

**Contents:** [Screenshots](#screenshots) · [What it does](#what-it-does) · [Repository layout](#repository-layout) ·
[Quick start](#quick-start) · [Try saying](#try-saying) · [Tests](#tests) · [How it is built](#how-it-is-built) ·
[Status](#status-and-roadmap) · [Credits](#credits)

## Screenshots

![Landing screen with the Gamma orb and two topic buttons](docs/screenshots/landing.webp)<br>**Landing.** Ask Gamma for a topic, or press a button.

### Solar System

| | |
|---|---|
| ![The Solar System with labelled planets, the asteroid belt and the Milky Way](docs/screenshots/solar-system.webp)<br>**Overview.** Planets on their orbits, the asteroid belt, and the real night sky behind them. | ![The Sun close up, with a churning surface and a soft glow](docs/screenshots/sun.webp)<br>**Sun.** A moving surface that darkens towards the edge. |
| ![Earth between day and night, with clouds, city lights and a blue atmosphere](docs/screenshots/earth.webp)<br>**Earth.** Real clouds, city lights on the night side, and the Moon behind. | ![Mars with its canyon and craters in relief, asteroids and Saturn in the distance](docs/screenshots/mars.webp)<br>**Mars.** Relief from measured heights: the canyon Valles Marineris is on the right. |

![Saturn casting a shadow on its rings, with a panel of facts](docs/screenshots/planet-info.webp)<br>**Planet facts.** Select a planet to fly to it and read about it. Saturn shades its rings.

### CPU

| | |
|---|---|
| ![The motherboard and processor with labelled parts](docs/screenshots/cpu.webp)<br>**CPU.** A processor on its motherboard, in layers you can switch on and off. | ![The open processor with the L3 cache selected and a panel of facts](docs/screenshots/cpu-die.webp)<br>**Inside the chip.** Move close and the lid fades. Select a part to read about it. |
| ![The processor's layers lifted apart](docs/screenshots/cpu-explode.webp)<br>**Explode.** Lift the lid, die and substrate apart. | ![The board with the heatsink and fan fitted](docs/screenshots/cpu-cooler.webp)<br>**Cooling.** Fit the heatsink and fan with one layer switch. |

![Build mode with the CPU, cooler and one RAM stick in place](docs/screenshots/build-mode.webp)<br>**Build a PC.** Place the parts in order, with a hint at each step.

## What it does

- **Landing screen.** The app opens with Gamma (an animated orb) in the centre. Say "open the solar system" or "open the CPU", or press a button.
  "Main menu" or the **Home** button brings you back. The buttons also work with no microphone or voice server.
- **Solar System.** Eight planets, the Sun and the Moon on orbits, with a speed slider, orbit lines, labels and a guided tour.
  Earth has real clouds, city lights and an atmosphere; Mercury, Mars and the Moon have measured relief; Saturn and its rings shade each other;
  an asteroid belt circles between Mars and Jupiter; the stars are the real night sky. The maps come from NASA and USGS (see [`CREDITS.md`](CREDITS.md)).
  Click a planet for its facts, or ask Gamma: "how many moons does Jupiter have?", "which planet has the shortest day?",
  "tell me more about Mars".
- **CPU.** A schematic processor on a full motherboard: 74 tappable parts in eight layers (package, cores, core internals, cache, memory and buses,
  I/O, power and clock, cooling). Every visible part has a label that never overlaps another; small parts label when you move close. Hover or tap
  a part to outline it; tapping a bus lights the bus and the parts it joins. Zoom in and the lid fades to show the die, or drag the **Explode** slider
  to lift the layers apart. The **Cooling** layer (off at first) fits a heatsink and fan. Ask "what does the ALU do", "show the cache",
  "show the cooling", or watch "run an instruction", "show a cache miss", "show the clock", "show multicore". Animations only run when you ask.
  The processor and board are a model made in Blender by a script in this repository, lit like a studio photo with reflections, soft shadows,
  focus blur and glow. General questions work too: "how does a CPU work?", "why does it get hot?".
- **Transitions.** Changing topic (by button or voice) fades the scene out and in while the orb turns pink and travels; Gamma says a short line
  for the topic she opens. "Show me the same idea in the CPU" bridges two topics; "what should I see next" suggests one you have not opened.
- **Build a PC.** In the CPU topic, **Build a PC** empties the board. Place the CPU, thermal paste, cooler, two RAM sticks and the two power
  cables in order; sockets glow, wrong spots are refused with a reason, and Power on runs an instruction through your build. Also by voice:
  "start building", "place the cooler", "what goes next", "undo". The mode itself (`src/topics/shared/build-mode.js`) is topic-neutral.
- **Voice.** Talk to Gamma by microphone. She compares parts across topics ("how is cache different from RAM"), varies repeated lessons and re-explains simply ("explain that simpler"). She answers from the lesson data first (fast), then from a local knowledge base built
  from NASA and Wikipedia text (with sources shown), and only then from a small local language model.
- **Memory.** Gamma remembers what you covered so "tell me more" continues across visits. "What do you remember?" and
  "forget everything" work by voice.
- **AR / mixed reality.** On an Android phone with Chrome, place the solar system on a table and tap the planets.
- **Phones and desktops.** The layout adapts, including a phone held sideways.

- **Smooth on modest machines.** A topic is prepared in the background before it appears, so opening one does not freeze the page. Effects step
  down on slower devices, and if a model or map does not load, the topic still opens with simpler shapes or without that detail.
- **Picks up where you were.** Refreshing the page keeps the open topic.

## Repository layout

| Folder | What it is |
|---|---|
| `solar-system/` | The web app (Three.js + Vite): landing page, topics, 3D scenes, AR, the orb and the voice client. |
| `voice-server/` | The local voice backend (Python): speech to text, scripted lesson rules, knowledge base, local LLM, text to speech, memory. |
| `docs/superpowers/` | Design documents and implementation plans for the topic system, the landing page and earlier topics (history). |
| `docs/screenshots/` | The images in this README. |
| `CREDITS.md` | Licences and credits for textures, space maps, text and models. |

Each of the first two folders has its own README with details: [`solar-system/README.md`](solar-system/README.md) and
[`voice-server/README.md`](voice-server/README.md).

## Quick start

You need Node.js and, for voice, Python 3 and [Ollama](https://ollama.com). The app works without the voice server (you can
still use the buttons, the 3D scene and click-to-select).

**1. The web app**

    cd solar-system
    npm install
    npm run dev          # http://localhost:5173

**2. The voice server (optional, in a second terminal)**

    cd voice-server
    python setup.py             # one step: venv, packages, models (about 170 MB), the language model, the knowledge base
    python setup.py --check     # only report what is missing
    .venv\Scripts\python.exe server.py

Or by hand:

    python -m venv .venv
    .venv\Scripts\python.exe -m pip install -r requirements.txt
    .venv\Scripts\python.exe download_models.py        # speech + voice models, roughly 170 MB
    ollama pull qwen2.5:1.5b                           # the small local language model
    .venv\Scripts\python.exe knowledge/fetch_corpus.py # optional: NASA + Wikipedia answers
    .venv\Scripts\python.exe knowledge/build_index.py
    .venv\Scripts\python.exe server.py

Reload the page and press **Talk** (browsers only allow the microphone after a tap). Headphones are recommended so Gamma does
not hear herself. The commands above use Windows paths; on macOS or Linux use `.venv/bin/python`.

**3. AR on an Android phone (optional)**

    cd solar-system
    npm run dev:ar       # serves https on your network; open the address on the phone

## Try saying

- "Open the solar system" / "main menu"
- "Show me Saturn", "take me to Mars"
- "How many moons does Jupiter have?", "how long is a year on Neptune?"
- "Which planet is the biggest?", "why does Venus spin backwards?"
- "Faster", "slower", "pause", "reset"
- "Open the CPU", "what does the ALU do", "run an instruction", "show the cooling"
- "How does a CPU work?", "why does it get hot?", "what is overclocking?"
- "Start building", "place the cooler", "what goes next"
- "Tell me more", "what do you remember about me?", "forget everything"

## Tests

    cd voice-server
    .venv\Scripts\python.exe -I tests/test_navigation.py
    .venv\Scripts\python.exe -I tests/test_lesson_rules.py
    .venv\Scripts\python.exe -I tests/test_topics.py
    .venv\Scripts\python.exe -I tests/test_topic_routing.py
    .venv\Scripts\python.exe -I tests/test_memory.py
    .venv\Scripts\python.exe -I tests/test_cpu.py
    .venv\Scripts\python.exe -I tests/test_cpu_faq.py
    .venv\Scripts\python.exe -I tests/test_build.py
    .venv\Scripts\python.exe -I tests/test_actions.py
    .venv\Scripts\python.exe -I tests/test_explain.py
    .venv\Scripts\python.exe -I tests/test_transitions.py

    cd solar-system
    npm test             # front-end logic tests
    npm run build        # production build
    npm run model        # rebuilds the CPU model with Blender 5.3 (needs `blender` on the PATH); only after changing it
    npm run space        # rebuilds the Solar System's maps with Blender; run `npm run space:fetch` first to download the sources
    npm run smoke        # drives the real page in headless Chrome

The voice tests above need no models. `tests/test_cpu_faq_match.py` needs only the downloaded search model.
General CPU answers are written in `solar-system/src/data/cpu-faq.json`; add an entry there to teach Gamma another one. The `tests/e2e*.py` scripts need a running server and the local language model.

## How it is built

The app is organised around **topics**. A topic is a lesson data file, a scene module that draws it in 3D, and a set of voice
rules. The shared shell (camera, selection, labels, AR, the orb and the voice client) does not know about any one topic, so a
new topic can be added without changing it. The landing screen is simply the state where no topic is
open. See the READMEs in each folder for how to add a topic.

## Status and roadmap

- Done: topic-agnostic app, Solar System topic, CPU topic (layers and four animations), realistic models and effects for both topics, Build a PC mode, orb transitions, landing page with voice and button navigation, local voice, knowledge base, memory, AR.
- Not yet tried on real hardware: the new models and effects, a microphone, or AR placement, on a phone or headset.

## Credits

Planet textures, NASA and USGS space maps, NASA and Wikipedia text, and the speech and language models are used under their own licences. See
[`CREDITS.md`](CREDITS.md). Wikipedia text is CC BY-SA 4.0, so the knowledge-base data is regenerated on each machine and is not
stored in this repository.
