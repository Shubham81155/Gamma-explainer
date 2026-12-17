# Solar System Explainer

Interactive 3D solar system (Three.js + Vite). Phase 1 of the lightweight 3D explainer plan.

## Run
    npm install
    npm run dev        # http://localhost:5173
    npm run build      # production build in dist/

Deep link to a planet: `/#saturn` (a topic works too: `/#solar-system`, `/#solar`)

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

To add one: write those three, add the builder to `TOPIC_BUILDERS` in `src/main.js`, add its ids to `TOPIC_META` in
`src/topics/registry.js`, and register the Python topic in `../voice-server/topics/__init__.py`. `dispose()` must remove
everything the topic added to `scene` and `world`.

AR placement size comes from the active topic (`topic.ar.scale` metres per scene unit, `topic.ar.lift` metres above the surface).

## Hooks for the AI orb and voice actions
`window.solar.select('earth')`, `.setSpeed(0..100)`, `.pause(true)`, `.reset()`, `.topic()` (active topic id) and
`.setTopic(id)`. A `planet:selected` event fires on `window` when a body is chosen.

## Texture credits
Planet, Moon, Sun and star-field textures from Solar System Scope (solarsystemscope.com/textures),
published under CC BY 4.0 (verify on their site). Attribution required if you publish.
