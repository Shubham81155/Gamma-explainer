# Solar System Explainer

Interactive 3D solar system (Three.js + Vite). Phase 1 of the lightweight 3D explainer plan.

## Run
    npm install
    npm run dev        # http://localhost:5173
    npm run build      # production build in dist/

The app opens on a **landing screen**: just Gamma (the orb) in the centre, a prompt, the Talk button and two quiet buttons
("Solar System", "Human Body"). Tap Talk (or tap Gamma) and say e.g. "open the solar system"; or use the buttons, which work
without the voice server or a microphone. The orb then shrinks to its corner and the camera flies in. To return: say
"main menu" / "start screen" / "back to the start", or press **Home** in the controls bar. ("go home" still just resets the
camera.) Both buttons are live: "open the human body" / "go to the human body" opens the body.

## The Human Body topic
Ten systems (skeletal, muscular, nervous, circulatory, respiratory, digestive, urinary, endocrine, lymphatic, integumentary),
about 170 parts, all drawn in code: no models, textures or credits. Shapes and sizes are schematic, not medical. A panel at the
right (behind a **Layers** button on phones) switches each system on or off; **Show all** turns everything on. Click a part
to read about it. Voice: "show the nervous system" (isolates it), "hide the skin", "turn on the muscles", "show all the
systems", "where is the liver", "what system is the pancreas in", "which bone is the longest". Data lives in
`src/data/human-body.json` (validated by `src/topics/human-body/validate.js`); each system's drawing code is in
`src/topics/human-body/gen/`, and parts without a custom shape use the generic shapes in `shapes.js`. A layer is built the
first time it is shown. `window.solar.layer(id, visible)` and `.isolate(id)` are the hooks.

### Animations
Nothing moves until you ask. The panel has a strip of toggles (**Living body**, **Heartbeat**, **Breathing**, **Blood flow**, **Nerve
signals**, **Joints**, **Walk**, **Wave**) and a speed button (0.5x, 1x, 2x). **Living body** runs the heartbeat, breathing and blood flow
together, and the blood swells with each beat. The camera moves in on what is animating (the heart, the chest, a single limb) and
returns when it stops; if you orbit, zoom or select a part yourself it stops steering and never snaps back. Heartbeat and breathing
are strong enough to see (the heart swells about 20%, the ribs and skin rise with each breath); blood cells and nerve signals glow
and leave short trails. By voice: "start the living body", "start the heartbeat", "show breathing", "show blood flow",
"show the nerve signals", "move the joints", "walk", "wave", "stop" (or "stop the heartbeat"), "faster", "slower", and one-off bends such as
"bend the right elbow", "bend the knee", "raise the left arm", "turn the head left", "open the mouth" (left and right mean the body's own sides).
Starting an animation shows what it needs (the heartbeat shows the heart). Blood cells and nerve signals travel along the same
waypoint paths the vessels and nerves are drawn from (arteries away from the heart, veins toward it, nerve signals away from
the brain stem; a path drawn the wrong way round has `"reverse": true` in the data, and `test/path-direction.test.js` checks
this). While joints move the body shows only the skeleton, and the layers you had come back afterwards (unless you changed
layers yourself meanwhile). Reset view, switching topic and leaving the body stop everything. With `prefers-reduced-motion`
the animations run at half speed. The scene draws only when something changes, so an idle body costs nothing.
Code: `src/topics/human-body/anim/` (`animator.js` controller, `pulse.js`, `streams.js` + `flow.js`, `joints.js`, `choreo.js` for walk and wave,
`living.js`, `director.js` for the camera; `src/framing.js` is the shell's camera ease); joints carry
`parent`, `paired`, `moves` and `direction` in `human-body.json`. Hooks: `window.solar.animate(id, on)`, `.joint(id, side)`,
`.tempo('up'|'down')`, `.stopAnimations()`. Animations run in AR too, but that has not been tried on a device.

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

To add one: write those three, add the builder to `TOPIC_BUILDERS` in `src/main.js`, add its ids to `TOPIC_META` in
`src/topics/registry.js`, and register the Python topic in `../voice-server/topics/__init__.py`. `dispose()` must remove
everything the topic added to `scene` and `world`.

AR placement size comes from the active topic (`topic.ar.scale` metres per scene unit, `topic.ar.lift` metres above the surface).

To add a topic to the landing: add it to `LANDING_TOPICS` in `src/landing.js` (set `available: true` once `TOPIC_BUILDERS` in
`src/main.js` has a builder for it), and to `NAV` / `NAMES` (and remove it from `COMING_SOON`) in `../voice-server/topics/__init__.py`.

## Hooks for the AI orb and voice actions
`window.solar.select('earth')`, `.setSpeed(0..100)`, `.pause(true)`, `.reset()`, `.topic()` (active topic id, or `'home'` on the
landing) and `.setTopic(id)` (`'home'` returns to the landing; asking for the open topic resets its view). A `planet:selected` event fires on `window` when a body is chosen.

## Texture credits
Planet, Moon, Sun and star-field textures from Solar System Scope (solarsystemscope.com/textures),
published under CC BY 4.0 (verify on their site). Attribution required if you publish.
