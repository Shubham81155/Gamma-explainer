# Solar System Explainer

Interactive 3D solar system (Three.js + Vite). Phase 1 of the lightweight 3D explainer plan.

## Run
    npm install
    npm run dev        # http://localhost:5173
    npm run build      # production build in dist/

The app opens on a **landing screen**: just Gamma (the orb) in the centre, a prompt, the Talk button and one quiet button
("Solar System"). Tap Talk (or tap Gamma) and say e.g. "open the solar system"; or use the buttons, which work
without the voice server or a microphone. The orb then shrinks to its corner and the camera flies in. To return: say
"main menu" / "start screen" / "back to the start", or press **Home** in the controls bar. ("go home" still just resets the
camera.) The button is live without the voice server.

Deep links skip the landing: `/#saturn` (a topic works too: `/#solar-system`, `/#solar`). No hash, or an unknown one, shows the landing.

    npm test           # pure-logic tests (URL hash routing), node --test

## Lesson data
All planet facts live in `src/data/solar-system.json`. Add or edit facts there, no code changes needed.
Sizes and distances are compressed for visibility (not to scale); orbital periods use real ratios.

## Topics
The app shows one *topic* at a time. A topic is three things:
1. a lesson data file in `src/data/<id>.json` (`title`, `notes`, `bodies` with `id`, `name`, `type`, `summary`, `facts`),
2. a scene module `src/topics/<id>.js` exporting `create<Name>Topic(env)` (see `solar-system.js` for the full shape:
   `bodies`, `home`, `timeControls`, `infoRows(def)`, `focusDistance(body)`, `update(dt, state)` returning true when a redraw is
   needed, `setOrbitsVisible(v)`, `ar: { scale, lift, label, onEnter, onExit }`, `dispose()`),
3. voice rules in `../voice-server/topics/<id>.py`.

The CPU topic (`src/topics/cpu/`, data in `src/data/cpu.json`) is the larger example: its parts are described by small shape specs in the JSON and built
lazily per layer through `src/topics/shared/` (`layers.js`, `panel.js`, `animator.js`, `streams.js`, which any topic with layers and on-demand animations can reuse).
The CPU adds label placement (`src/labels.js`, which keeps labels from overlapping), outlines and bus routes (`src/topics/cpu/highlight.js`), generated surface textures
(`textures.js`), an environment map for reflections (`environment.js`) and shadows. The CPU data is generated: edit `scripts/cpu-data/` (the source of truth for the parts) and run
`node scripts/build-cpu-data.mjs src/data/cpu.json`.
Deep links: `/#cpu` or `/#processor`. Voice commands for layers and animations reach the active topic through `window.solar.layer/isolate/animate/tempo`.

To add one: write those three, add the builder to `TOPIC_BUILDERS` in `src/main.js`, add its ids to `TOPIC_META` in
`src/topics/registry.js`, and register the Python topic in `../voice-server/topics/__init__.py`. `dispose()` must remove
everything the topic added to `scene` and `world`.

AR placement size comes from the active topic (`topic.ar.scale` metres per scene unit, `topic.ar.lift` metres above the surface).

To add a topic: (1) add an entry to `src/data/topics.json`, the one manifest read by the landing, the deep links and the voice server (id, label,
spoken names, intro line, description, bridges); (2) add a loader to `TOPIC_LOADERS` in `src/main.js` (topics load on demand, so the landing stays light);
(3) add the Python topic module under `../voice-server/topics/`. Voice actions are listed in `src/data/actions.json`; tests keep that list, the server
whitelist and the browser handlers (`src/actions.js`) in step.

## The CPU model
The processor and its board are one Blender-made file, `public/models/cpu.glb`, with a node for every part id in `src/data/cpu.json`. Explore and
Build mode both use it. `scripts/blender/build_cpu.py` generates it (`npm run model`, needs Blender 5.3 as `blender` on the PATH). If the file is
missing or fails to load, simple shapes are generated from the lesson data instead (`src/topics/cpu/shapes.js`).

A topic is not drawn until its shaders are built in the background (`prepareTopic` in `src/main.js`), so opening one does not freeze the page.

## The Solar System's files
`public/textures` holds the planets' photos (`npm run optimize`). `public/space` holds what NASA data adds: Earth's clouds and city lights, relief for
Mercury, Mars and the Moon, the Milky Way, the real stars, and the asteroids. `npm run space:fetch` downloads the sources to `space-original/` (about
60 MB, not in git) and `npm run space` turns them into those files (needs Blender 5.3 as `blender` on the PATH). What each body gets is listed in
`src/topics/space/looks.js`; the shaders are in `src/topics/space/materials.js`. If a file does not load, the scene opens without that detail.

A topic picks its post-processing with `effects`: `true` for all of it, or `{ occlusion, blur, glow: [strength, spread, brightness] }`.

## Hooks for the AI orb and voice actions
`window.solar.select('earth')`, `.setSpeed(0..100)`, `.pause(true)`, `.reset()`, `.topic()` (active topic id, or `'home'` on the
landing) and `.setTopic(id)` (`'home'` returns to the landing; asking for the open topic resets its view). A `planet:selected` event fires on `window` when a body is chosen.

## Texture credits
Planet, Moon and Sun textures from Solar System Scope (solarsystemscope.com/textures),
published under CC BY 4.0 (verify on their site). Attribution required if you publish.
