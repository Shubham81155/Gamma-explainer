# Human Body Animation, Round 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the Human Body animations easy to see and good to watch: the camera frames the action, motion is bigger and linked, joints move smoothly (plus walk and wave), and the generated shapes are rounder.

**Architecture:** Same animator/module architecture as Phase C. A small camera-framing helper in the shell (`src/framing.js`) is driven by a topic-side director that frames on animation start and releases on stop. Existing modules (pulse, streams, flow, joints) get stronger numbers and new visuals; three new modules are added (`living-body`, `walk`, `wave`). Geometry detail is raised in the shared shape generators under a triangle budget.

**Tech Stack:** Three.js (WebGL), Vite, `node --test` (front end), Python test scripts (voice server).

**Spec:** `docs/superpowers/specs/2026-12-17-human-body-animation-v2-design.md`

## Global Constraints

- Everything stays generated in code. No third-party models, textures or credits.
- Animations run only when asked. Idle means `topic.update(dt)` returns false and nothing redraws.
- A module is `{id, start, stop, update(dt, t, tempo), done?, idle?, dispose?}`. The shell redraws only when `update` returns true.
- Tests construct the topic with `ui: null` or a partial `ui`: every new `ui` hook is optional (`ui?.frameView?.()`).
- `human-body.json` keeps the exact `json.dumps(indent=1, ensure_ascii=False)` + CRLF recipe. This plan does not need to change it.
- Left and right mean the body's own sides; the +x side is the patient's left.
- Frame cost stays near the Phase C baseline: with every animation on, the whole `update` stays well under 1 ms in the test below, and total triangles with every layer on stay under 400,000.
- Commit by explicit path. End commit messages with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Run front-end tests with `cd solar-system && npm test`; Python tests with `cd voice-server && .venv/Scripts/python.exe -I tests/<file>.py`.

## Review Focus

1. The user orbits, zooms or taps while the camera is framed on an animation: the app stops steering for that run and releasing must NOT yank the camera back. (Task 1.)
2. `prefers-reduced-motion`: framing jumps instead of easing, and nothing extra animates. (Task 1.)
3. Idle after everything stops: no `stream:` mesh left, rig at rest, ribs/skin/heart restored, `update()` false, no framing in flight. (Tasks 2, 3, 5.)
4. Living body and its children: stopping one child must not stop the others; stopping the composite stops only the children it started; the composite ends itself when all its children are off. (Task 4.)
5. Walk/wave versus joints/layers: starting any of the three stops the others; stop restores the exact rest pose and the user's earlier layers (Phase C pose ownership still holds). (Task 5.)

---

## File Structure

- Create `solar-system/src/framing.js` — camera ease-to/return, cancellable (shell side).
- Create `solar-system/src/topics/human-body/anim/director.js` — decides what to frame for each animation.
- Create `solar-system/src/topics/human-body/anim/living.js` — the Living body composite module.
- Create `solar-system/src/topics/human-body/anim/choreo.js` — walk and wave.
- Modify `main.js` (framing hooks), `anim/animator.js` (onStart/onStop), `anim/pulse.js`, `anim/streams.js`, `anim/flow.js`, `anim/joints.js`, `anim/index.js`, `index.js` (topic), `shapes.js`, `context.js`, `gen/*.js` (sphere helper), `voice-server/topics/human_body.py`, docs.
- Tests (new): `framing.test.js`, `anim-director.test.js`, `anim-living.test.js`, `anim-choreo.test.js`, `body-detail.test.js`; extend `animator.test.js`, `anim-pulse.test.js`, `anim-flow.test.js`, `anim-joints.test.js`, `voice-server/tests/test_human_body.py`.

---

### Task 1: Camera framing for animations

**Files:**
- Create: `solar-system/src/framing.js`, `solar-system/src/topics/human-body/anim/director.js`
- Modify: `solar-system/src/main.js`, `solar-system/src/topics/human-body/anim/animator.js`, `solar-system/src/topics/human-body/index.js`
- Test: `solar-system/test/framing.test.js`, `solar-system/test/anim-director.test.js`, `solar-system/test/animator.test.js`

**Interfaces:**
- Produces `createFraming({ THREE, camera, controls }) → { frameTo({ target: Vector3, distance: number, seconds?: number }): void, release(seconds?: number): void, cancel(): void, update(dt: number): boolean, isActive(): boolean }`. `frameTo` keeps the camera's current direction from the orbit target and moves camera and `controls.target`. The first `frameTo` of a run remembers the user's view (position and target). `release` eases back to it. `cancel` forgets the saved view and stops steering. `update` returns true while moving. `seconds` defaults to 1.0; `0` jumps. Easing is ease-in-out cubic.
- Produces `createAnimator({..., onStart?: (id) => void, onStop?: (id) => void})`: called after the module's own `start()`/`stop()`, once per real start/stop.
- Produces `createDirector({ THREE, ui, root, data, reducedMotion }) → { started(id: string): void, stopped(id: string, stillRunning: string[]): void, frameJoint(jointId: string, side: 'left'|'right'|'both'): void }`. It calls `ui?.frameView?.({ x, y, z }, distance, seconds)` with a WORLD-space target (convert body-space with `root.localToWorld`) and `ui?.releaseView?.(seconds)`. `seconds` is 0 under reduced motion, else 1.0. `stopped` frames the most recently started of `stillRunning` if any, else releases.
- Frame table (body-space target, distance): `heartbeat` [0.3,13.6,0.4] 9; `breathing` [0,13.5,0.3] 11; `blood-flow` [0,11.5,0] 19; `nerve-signals` [0,10,0] 25; `living-body` [0,12,0] 17; `joints` [0,10,0] 26; `walk` [0,9,0] 26; `wave` [0,13,0] 16. A single joint (`frameJoint`): target is the average position of the joint's `moves` parts' anchors (x mirrored for `right`, x=0 for `both`), distance `max(7, 2.4 × the largest distance of those parts from the target + 4)`.
- Shell: `topicEnv.ui.frameView(world, distance, seconds)` and `ui.releaseView(seconds)` call the shell's framing. Not used in AR. Selecting a body, Reset view, Home, switching topic, any `controls` `start` event, and a new intro all call `framing.cancel()`.

- [ ] **Step 1: Write failing tests.** `framing.test.js` with a fake camera (`THREE.PerspectiveCamera`) and fake controls `{ target: new Vector3(0,10,0) }`:
  - `frameTo` then `update(1.1)` leaves `controls.target` at the requested target and `camera.position.distanceTo(target)` = the distance, direction unchanged.
  - Mid-way (`update(0.5)`) the camera has moved but not arrived (`isActive()` true); after arrival `update` returns false.
  - `release()` then `update(1.1)` restores the position and target from before the first `frameTo`, within 1e-6. Two `frameTo` calls then one `release` still restore the ORIGINAL view.
  - After `cancel()`: `isActive()` false, `update` returns false, and `release()` does nothing (the camera stays where the user left it).
  - `seconds: 0` jumps immediately.
  `animator.test.js` additions: `onStart('a')` once on first start and not on a repeat start; `onStop('a')` once on stop, also from `stopAll` and from `done()`. `anim-director.test.js` builds the real topic (`createHumanBodyTopic({ THREE, world, scene, tex: () => null, ui }, real)`) with `ui = { frameView: spy, releaseView: spy }` and asserts: `animate('heartbeat', true)` → one `frameView` call whose target is within 0.01 of world [0.3,13.6,0.4] and distance 9; starting `breathing` too frames breathing (latest wins); stopping breathing re-frames heartbeat; stopping the last one calls `releaseView` once; `joint('knee','left')` frames a target with x > 0.5 and `joint('knee','right')` x < -0.5; reduced motion (stub `matchMedia`) passes seconds 0; `ui: null` never throws.
- [ ] **Step 2:** Run `npm test`. Expected: the new tests FAIL (modules missing).
- [ ] **Step 3: Implement** `framing.js` and `director.js` to the interfaces above; add `onStart`/`onStop` to the animator; in `index.js` create the director, pass `onStart`/`onStop` to `createAnimator`, call `director.frameJoint` from `joint()` after the bend starts. In `main.js` create the framing, expose the two `ui` hooks, call `framing.update(dt)` each frame (set `dirty` while it returns true; skip in XR), and wire the cancel points listed in Interfaces.
- [ ] **Step 4:** Run `npm test` and `npm run build`. Expected: all pass.
- [ ] **Step 5: Commit** the files above by path ("Frame the camera on the animation that is running").

---

### Task 2: Stronger heartbeat and breathing; shared vitals

**Files:** Modify `anim/pulse.js`, `index.js` (create and pass `vitals`), `anim/index.js`. Test: `solar-system/test/anim-pulse.test.js`.

**Interfaces:**
- Produces `env.vitals = { beat: number }` (0..1), created in `index.js` and passed to `createAnimations`. `createHeartbeat(env)` writes `vitals.beat` every frame (1 at the lub peak, falling to 0 by phase 0.2, small bump at the dub) and sets it to 0 on `stop`.
- New constants: heart lub `+0.22` (was 0.10), dub `+0.10` (was 0.05); `LUNG_GROWTH = 0.14`; breathing also lifts the `ribs` and `sternum` anchors by `+0.25` in y and `+0.15` in z at full breath and scales the `skin` anchor by `(1.015, 1.004, 1.02)` at full breath. `stop` restores exact rest values (position and scale) of every anchor touched.

- [ ] **Step 1: Write failing tests** (in the existing style): `beatScale(0)` between 1.2 and 1.25; `beatScale(0.25)` between 1.08 and 1.12; `beatScale(0.6)` exactly 1; heart anchor scale reaches ≥ 1.2 within 0.9 s of starting; `vitals`-driven: `topic` exposes no vitals, so assert through a stream test later; here test `createHeartbeat` directly with a stub env (`anchors`, `layers`, `vitals`) that `vitals.beat` is 1 at phase 0, < 0.05 at phase 0.3 and 0 after `stop`. Breathing: at full breath the lung scale ≥ 1.13, `ribs` anchor y is ≥ rest + 0.2, `skin` anchor scale.y is > 1 and < 1.02; after `stop` all of those equal their rest values exactly; with tempo change mid-run nothing jumps (existing test stays green).
- [ ] **Step 2:** Run `npm test`. Expected: the new assertions FAIL.
- [ ] **Step 3: Implement** the constants and the extra anchors in `pulse.js` (look anchors up with `anchors.get(id)`; skip any that are missing); thread `vitals` through `index.js` → `createAnimations(env)`.
- [ ] **Step 4:** `npm test`. Expected: all pass (update any older assertion that pinned the old 0.10 / 0.05 / 0.08 numbers; each such change gets a one-line ledger Ruling).
- [ ] **Step 5: Commit** ("Make the heartbeat and breathing clearly visible").

---

### Task 3: Bigger, glowing blood and nerve particles with trails

**Files:** Modify `anim/streams.js`, `anim/flow.js`. Test: `solar-system/test/anim-flow.test.js`.

**Interfaces:**
- `createStreams(THREE, parent, specs, opts)`: spec gains `trail?: number` (extra ghost copies per particle, default 0) and `pulse?: () => number` (size multiplier, default 1). Instance layout: all heads first (indices `0..total-1`, exactly as before), then trail layer `j` (1..trail) at indices `total*j + headIndex`. Each trail copy sits `j × size × 2.2` path units behind its head, has scale `size × (1 − j/(trail+1))`, and a colour fading with `j`. Hidden or past-the-end heads hide their trails. `mesh.count` = total instances; the returned `count` stays the number of heads. The material is additive with `depthWrite:false` and `toneMapped:false`; head colours are brightened by 1.4.
- `createBloodFlow(env)`: size `max(0.12, path.radius × 1.6)`, `trail: 2`, `pulse: () => 1 + 0.5 × vitals.beat`. `createNerveSignals(env)`: size `max(0.14, path.radius × 2.4)`, `trail: 5`, colour `#fff2a8`. Both read `env.vitals` (from Task 2; default `{beat: 0}` if absent).

- [ ] **Step 1: Write failing tests:** with `trail: 2` a one-path stream has `mesh.count` = 3 × heads and `count` = heads; head indices keep their old positions (the existing tests stay green); the first trail copy is exactly `size × 2.2` behind its head along the path and smaller; a hidden spec hides trails too; `pulse: () => 2` doubles every head's scale; the material is additive (`blending === THREE.AdditiveBlending`). At topic level: running blood flow plus nerve signals together stays ≤ 1,500 instances in total (budget) and `topic.update(0.016)` for both running averages under 1 ms over 200 frames; with `vitals.beat` 1 the blood particles are larger than with 0 (drive via heartbeat running in the same topic: sample particle scale at the lub peak and at phase 0.5).
- [ ] **Step 2:** `npm test`. Expected: new tests FAIL.
- [ ] **Step 3: Implement** to the interfaces. Keep `dispose` freeing every new geometry/material.
- [ ] **Step 4:** `npm test`. Expected: all pass, including every earlier flow, path-direction and both-sides test (adjust only tests that assumed trail-free instance counts; ledger the ruling).
- [ ] **Step 5: Commit** ("Make blood cells and nerve signals bigger, glowing and trailing").

---

### Task 4: Living body (linked animations) and panel button

**Files:** Create `anim/living.js`; modify `anim/index.js`, `index.js`, `anim/director.js` (frame entry already in the table). Test: `solar-system/test/anim-living.test.js`.

**Interfaces:**
- `createLiving({ controls }) → module` with id `living-body`. `env.controls = { animate(id, on): boolean, isRunning(id): boolean }` is supplied by `index.js` (wrapping the topic's own `animate` and `animator.isRunning`, so prerequisites run). `start()` starts each of `['heartbeat','breathing','blood-flow']` that is not already running and remembers which it started. `stop()` stops only those it started and that are still running. `done()` returns true once it has started and none of the three is running. `idle: () => true` (the children draw). `ANIMATION_META` gets `{ id: 'living-body', label: 'Living body' }` as the FIRST entry; its prerequisite is a no-op.

- [ ] **Step 1: Write failing tests** (real topic): `animate('living-body', true)` runs heartbeat, breathing and blood-flow and `isAnimating` is true for all four ids; `topic.update(0.05)` is true; the blood particles pulse with the heart (reuse Task 3's sample method); stopping `heartbeat` alone leaves breathing, blood-flow and the composite running; stopping `breathing` and `blood-flow` as well ends the composite on the next `update` (`isAnimating('living-body')` false) with `update` finally false; with heartbeat running BEFORE, `animate('living-body', false)` leaves heartbeat running; `stopAnimations()` stops everything and leaves no `stream:` mesh, anchors at exact rest, and `update` false; the panel strip shows a `Living body` button first (`document`-less test: assert `ANIMATION_META[0].id`).
- [ ] **Step 2:** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** `living.js`; register it in `createAnimations` (modules list and meta); build `controls` in `index.js` after `animate` is defined (closure).
- [ ] **Step 4:** `npm test`. Expected: all pass.
- [ ] **Step 5: Commit** ("Add a Living body mode that runs heart, breathing and blood together").

---

### Task 5: Smooth joints, walk and wave

**Files:** Create `anim/choreo.js`; modify `anim/joints.js`, `anim/index.js`, `index.js`, `anim/director.js` (frames exist). Test: `solar-system/test/anim-choreo.test.js`, `solar-system/test/anim-joints.test.js`.

**Interfaces:**
- `joints.js` exports `envelope(u: number): number` (0..1): smootherstep rise over `u∈[0,0.35]`, 1 on `[0.35,0.65]`, smootherstep fall over `[0.65,1]`. A bend's angle is `peak × envelope(u) + from × (1−u)` as before (blend from the current angle). `peakOf` becomes 70% of the upper range, capped at 90°.
- `choreo.js` exports `walkAngles(phase: number): { id: string, side: 'left'|'right', deg: number }[]` and `waveAngles(phase)` (phase 0..1, periodic), and `createChoreo({ id: 'walk'|'wave', rig, data, pose, controls }) → module`. Walk: hips ±25° in antiphase, knees flex 0..45° on each leg's forward swing, shoulders opposite to the same-side hip (±20°), elbows 0..25°; 1.2 s per cycle. Wave: right shoulder ≥ 120° throughout, right elbow oscillating 30°..90°, right wrist ±20°, all left joints 0; 0.9 s per cycle. All angles lie inside each joint's `rangeDeg`. Each frame: `rig.setAngle(id, side, deg × blend)` with `blend` ramping 0→1 over 0.6 s from start. `start()` stops `joints`, `walk`, `wave` (the others) through `controls.animate(...,false)`, then `pose.enter()`; `stop()` does `rig.reset()` and `pose.exit()`. Starting `joints` (demo or `joint()`), or any bend, stops walk and wave. `ANIMATION_META` gains `walk` ("Walk") and `wave` ("Wave") after `joints`. `controls` is the same object as in Task 4.

- [ ] **Step 1: Write failing tests:** `envelope(0)=0`, `envelope(0.5)=1`, `envelope(1)=0`, `|envelope(0.01)| < 0.01`, `envelope(0.35)=1`; a bend holds ≥ 95% of its peak for ≥ 25% of its 2 s; `walkAngles(0.25)`: left hip = +25 and right hip = −25; left shoulder has the opposite sign of the left hip; `walkAngles(0)` deeply equals `walkAngles(1)`; every angle of both functions, over 50 phases, is inside its joint's range (read from `real.joints`); knees never negative and reach ≥ 30. `waveAngles`: right shoulder ≥ 120 for 50 phases, right elbow spans ≥ 40°, left side all 0. Topic level: `animate('walk', true)` isolates skeletal and moves hips/knees on both sides after 1 s (use `topic.rig.angle`); `animate('wave', true)` stops walk and the reverse; `joint('elbow','left')` while walking stops walking; `animate('walk', false)` leaves `topic.rig.isRest()` true, `update` false, and the earlier layers back (Phase C ownership: if the test changes layers mid-walk they are NOT forced back); `animate('joints', true)` stops walk. Existing joint tests that pinned the 50% peak are updated and ledgered.
- [ ] **Step 2:** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** to the interfaces.
- [ ] **Step 4:** `npm test` and `npm run build`. Expected: all pass.
- [ ] **Step 5: Commit** ("Smooth the joint bends and add walk and wave").

---

### Task 6: Rounder shapes under a triangle budget

**Files:** Modify `shapes.js`, `context.js`, `gen/digestive.js`, `gen/integumentary.js`, `gen/lymphatic.js`, `gen/skeletal.js` (and any other `new THREE.SphereGeometry(` / `LatheGeometry` / `TubeGeometry` user found by grep). Test: `solar-system/test/body-detail.test.js`.

**Interfaces:**
- `context.js` base gains `sphere(): BufferGeometry` (cached under key `'sphere'`, `SphereGeometry(1, 32, 24)`); every generator uses it instead of its own factory. `shapes.js`: lathe radial segments 12 → 20; the bone profile becomes a smooth profile sampled to ≥ 24 points through the same control points (e.g. `THREE.SplineCurve`); the spindle uses 20 samples; tubes use 12 radial segments.

- [ ] **Step 1: Write failing tests** (real topic, `layers.showAll()` through `topic.setLayer` for every system, then traverse `world`): no `SphereGeometry` with `widthSegments < 32`; every `LatheGeometry` has `parameters.segments ≥ 20`; the bone geometry has ≥ 24 profile points; every `TubeGeometry` has `radialSegments ≥ 12`; total triangles (`index.count/3`, times `mesh.count` for instanced meshes) are `< 400000` and `> 218000` (rounder than before, still inside the budget). Print the total in the failure message.
- [ ] **Step 2:** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** the changes. If the budget is exceeded, lower the detail of the largest contributors (instanced sphere clouds first), not the bones.
- [ ] **Step 4:** `npm test` and `npm run build`. Expected: pass.
- [ ] **Step 5: Commit** ("Round off the generated bones, organs and vessels").

---

### Task 7: Voice commands, README and phone checklist

**Files:** Modify `voice-server/topics/human_body.py`, `voice-server/tests/test_human_body.py`, `solar-system/README.md`, `voice-server/README.md`, `docs/phone-test-checklist.md`.

**Interfaces:** `ANIMATIONS` gains `living-body`: ("living body", "body alive", "bring the body to life", "bring it to life", "come alive"); `walk`: ("walking", "walk"); `wave`: ("waving", "wave hello", "wave"). `_animate` accepts the new ids (check how it validates ids today and extend it). `intent_hints` mention them. Questions stay questions: the Phase C rule (commands must START the sentence after polite lead-ins) is unchanged.

- [ ] **Step 1: Write failing rows:** "start the living body", "bring the body to life", "show the living body" → animate `living-body` on; "walk", "start walking", "make the body walk" → `walk`; "wave", "wave hello", "please wave" → `wave`; "stop walking", "stop the wave", "turn off the living body" → that id off; "stop" still stops all. Not commands: "what is a wave", "why do we walk on two legs", "does the body come alive after death", "how does the living body work", "when does walking start". Existing rows stay green ("raise the left arm" is still a joint).
- [ ] **Step 2:** Run `test_human_body.py`. Expected: new rows FAIL.
- [ ] **Step 3: Implement** the aliases and validator change; update the three docs (Animations subsection: new modes, framing, "not tested on a device"; checklist: add Living body, Walk, Wave and the camera framing to the microphone and AR lists).
- [ ] **Step 4:** Run all six Python test files, `npm test`, `npm run build`. Expected: all pass.
- [ ] **Step 5: Commit** ("Voice commands and docs for the new animation modes").

---

## Closing checks (run after Task 7, before the final review)

- All suites and the build green on the branch.
- Real-browser check (headless Edge driver as in Phase C, Vite on port 5173, no voice server needed): for each animation, take a screenshot after 2 s and compare the camera distance before/start/stop (it moves in, then returns); orbit by a drag mid-animation, stop the animation, and confirm the camera does NOT snap back; confirm Living body, Walk and Wave visibly move the body; confirm frames are identical when idle; confirm 0 JS errors. View the screenshots and say plainly what looks right or wrong.
- State plainly what was not tested: microphone, AR on a device or headset, real touch, phone performance, reduced motion in practice.
