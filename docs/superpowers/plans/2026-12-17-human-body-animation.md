# Human Body Animation (Phase C) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Animate the Human Body: heartbeat, breathing, blood flow, nerve signals and joint movement, each started only when asked (by voice, a small panel strip, or `window.solar.animate`).

**Architecture:** One animator controller (`anim/animator.js`) owns start/stop/tempo and idle detection; each animation is a module `{ id, start, stop, update(dt, t, tempo), dispose }` created in `anim/index.js`. Blood flow and nerve signals share one instanced particle engine that follows the existing waypoint paths. Joint movement drives the mirrored part groups through forward kinematics from a small joint hierarchy added to the data.

**Tech Stack:** Three.js, Vite, node:test (headless, real `three`, fake DOM), Python voice server (`voice-server/topics/human_body.py`).

**Spec:** `docs/superpowers/specs/2026-12-17-human-body-animation-design.md` (this phase), parent `docs/superpowers/specs/2026-12-17-human-body-topic-design.md`. Phase B plan: `docs/superpowers/plans/2026-12-17-human-body-phase-b.md`.

## Global Constraints

- Nothing animates by default; opening the body, Reset view and leaving the topic stop everything and restore every moved part.
- The shell redraws only when `topic.update()` returns true: running animation returns true, idle returns false (never a constant true).
- No new runtime dependency; no per-particle meshes (instanced only); no models or audio.
- Five animation ids, exactly: `heartbeat`, `breathing`, `blood-flow`, `nerve-signals`, `joints`. Tempo steps `0.5`, `1`, `2` (default `1`).
- Reduced motion (`matchMedia('(prefers-reduced-motion: reduce)')`): animations start when asked but run at half effective tempo.
- Heart rate 72 bpm x tempo; breathing cycle 4 s / tempo.
- Voice actions are whitelisted and validated by the body topic: `animate {id, on}` (`id` an animation id, or `all` only with `on:false`), `joint {id, side}` (`side` `left|right|both`, default `both`), `tempo {direction}` (`up|down`).
- Solar system, landing and Phase B behaviour and tests stay unchanged (the existing 102 + 6 Python test files stay green).
- Spoken answers contain none of: `diagnos`, `treat`, `cure`, `symptom`, `disease`, `medicine`.
- Commit by explicit path on branch `human-body-animation`; end commit messages with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Idle means idle: after any animation is stopped, after `stopAll`, Reset view, switching topic, and on a fresh open, `update()` returns false, every moved part is back at its rest transform (scale, position, matrix), and no particle mesh remains in the scene. (Tasks 1 to 6)
2. Nothing animates something invisible: starting an animation turns its layer on; turning a layer off mid-animation hides that layer's particles and parts' motion cues; hidden items' particles are not drawn. (Tasks 2 to 4)
3. Joints: left and right move independently; angles clamp to `rangeDeg`; a y-axis joint with mirrored parts (neck) turns both sides the same way; the previous layers return when the pose ends but NOT if the user changed layers meanwhile; a selected bone that moves does not leave a stale info card or label. (Tasks 5, 6)
4. Direction: every artery leads away from the heart and every vein toward it, every nerve signal travels away from the brain/cord except the optic nerves; a path authored the wrong way round carries `reverse: true` in the data. (Tasks 3, 4)
5. Voice collisions: "show breathing" (animation) vs "show the respiratory system" (layer); "show the heart" (select) vs "start the heartbeat"; "stop", "pause", "faster" in the body vs the solar system; "bend the knee" vs "where is the knee" and "show the knee". (Task 7)

---

## File structure

- Create `solar-system/src/topics/human-body/anim/animator.js`: controller.
- Create `anim/index.js`: `ANIMATION_META`, `createAnimationModules(env)`.
- Create `anim/pulse.js`: heartbeat and breathing modules and the pure curves.
- Create `anim/streams.js`: instanced particle engine along paths.
- Create `anim/flow.js`: blood-flow and nerve-signal modules (specs for the engine).
- Create `anim/joints.js`: forward kinematics, rig, joint module.
- Modify `index.js`, `panel.js`, `validate.js`, `src/main.js`, `src/voice.js`, `src/style.css`, `src/data/human-body.json`.
- Modify `voice-server/topics/human_body.py`, `voice-server/tests/test_human_body.py`.
- Tests under `solar-system/test/`: `animator.test.js`, `anim-pulse.test.js`, `anim-flow.test.js`, `path-direction.test.js`, `anim-joints.test.js`, plus additions to `human-body-topic.test.js`, `human-body-data.test.js`.

---

### Task 1: Animator controller, topic hooks, panel strip, shell wiring

**Files:**
- Create: `solar-system/src/topics/human-body/anim/animator.js`, `anim/index.js`
- Modify: `index.js`, `panel.js`, `src/main.js`, `src/style.css`
- Test: `solar-system/test/animator.test.js`, additions to `solar-system/test/human-body-topic.test.js`

**Interfaces:**
- Produces `anim/animator.js`:
  `createAnimator({ modules, reducedMotion = false, onChange = () => {} }) -> { start(id): boolean, stop(id): void, stopAll(): void, isRunning(id): boolean, running(): string[], tempo(): number, setTempo(n): void, faster(): number, slower(): number, update(dt): boolean, dispose(): void }`.
  A module is `{ id, start(), stop(), update(dt, t, tempo), dispose?() }`. `tempo` passed to modules is the effective tempo (`tempo * (reducedMotion ? 0.5 : 1)`); `t` is seconds since that module started. `start` of an unknown id returns false; `update` returns true only while at least one module runs. `onChange()` fires after every start/stop/tempo change.
- Produces `anim/index.js`: `ANIMATION_META = [{id:'heartbeat',label:'Heartbeat'},{id:'breathing',label:'Breathing'},{id:'blood-flow',label:'Blood flow'},{id:'nerve-signals',label:'Nerve signals'},{id:'joints',label:'Joints'}]` and `createAnimationModules(env) -> module[]` (empty list in this task; later tasks add to it).
- Produces on the topic object: `animate(id, on): boolean`, `isAnimating(id): boolean`, `tempo(direction): number` (`'up'|'down'`), `stopAnimations(): void`, and `update(dt)` returning `animator.update(dt)`. `reset()` and `dispose()` call `stopAnimations()`.
- Produces `buildPanel(doc, panel, systems, { onToggle, onIsolate, onAll, animations, onAnimate, onTempo })` where `animations` is `ANIMATION_META`; the panel gains `syncAnimations(isRunning, tempo)`. Buttons: `button.tp-anim[data-animation=<id>]` with `aria-pressed`, and `button.tp-tempo` labelled `1x` (text `0.5x`/`1x`/`2x`).
- Produces `window.solar.animate(id, on) -> boolean`, `window.solar.tempo(dir) -> number|false`; both set `dirty = true`.

- [ ] **Step 1: Write the failing tests.** `animator.test.js` with fake modules `{id, start, stop, update}` counting calls: idle `update(0.1) === false`; after `start('a')` update returns true and the module receives `(0.1, 0.1, 1)` then `(0.1, 0.2, 1)` approximately; `stop('a')` calls module `stop` once, update false; `start('zzz') === false`; `stopAll` stops every running module; `faster()` goes 1 to 2 and clamps at 2, `slower()` 1 to 0.5 and clamps at 0.5; `reducedMotion:true` passes tempo 0.5; `dispose` stops all and calls module `dispose`; `onChange` fires on start, stop and tempo. Topic tests: `topic.update(0.1) === false` on open; `topic.animate('nope', true) === false`; `topic.tempo('up')` returns 2, `reset()` leaves tempo untouched; the fake-DOM panel renders five `tp-anim` buttons plus `tp-tempo`, a click calls `onAnimate(id, true)` then `onAnimate(id, false)` after `syncAnimations(id => id === 'heartbeat', 1)` set `aria-pressed="true"`.
- [ ] **Step 2: Run `cd solar-system && npm test`.** Expected: the new tests FAIL (modules missing).
- [ ] **Step 3: Implement** `animator.js`, `anim/index.js`, the topic wiring (create the animator with `createAnimationModules({ THREE, root, anchors, parts, layers, data, context })` and `reducedMotion` from `matchMedia` when present), the panel strip (below the layer rows, above Show all), the two `window.solar` hooks in `main.js`, and the strip's CSS (compact row, wraps on phones, uses the existing panel colours).
- [ ] **Step 4: Run `npm test` and `npm run build`.** Expected: all pass, build succeeds.
- [ ] **Step 5: Commit** `solar-system/src solar-system/test`: "Add the animation controller and panel strip".

---

### Task 2: Heartbeat and breathing

**Files:**
- Create: `anim/pulse.js`
- Modify: `anim/index.js`, `index.js` (animate prerequisites)
- Test: `solar-system/test/anim-pulse.test.js`

**Interfaces:**
- Consumes: Task 1 module shape; `anchors` (Map item id to `THREE.Group`, one anchor per part positioned at the part's centre, so scaling an anchor scales about the part's centre); `layers.reveal(id)`.
- Produces `anim/pulse.js`: pure `beatScale(phase) -> number` (phase in [0,1); returns >= 1, peak about 1.10 at phase 0 "lub", a smaller second peak about 1.05 at phase 0.25 "dub", back to exactly 1 by phase 0.5 and between), pure `breathAmount(phase) -> number` (`(1 - cos(2*pi*phase)) / 2`, 0 at phase 0, 1 at 0.5); `createHeartbeat({ anchors }) -> module` (id `heartbeat`, scales anchor `heart`, 72 bpm x tempo); `createBreathing({ anchors }) -> module` (id `breathing`, lungs `left-lung` and `right-lung` scale by `1 + 0.08 * b`, anchor `diaphragm` moves down `0.4 * b` from its rest y, 4 s / tempo).
- Topic prerequisites in `animate(id, true)`: `heartbeat` calls `layers.reveal('heart')`; `breathing` reveals `right-lung`, `left-lung` and `diaphragm`. Stopping restores scale `(1,1,1)` and rest position exactly.

- [ ] **Step 1: Write the failing tests.** `beatScale(0) > 1.08`, `beatScale(0.25) > 1.03 && < beatScale(0)`, `beatScale(0.4) === 1`, all values `>= 1` over a 200-point sweep; `breathAmount(0) === 0`, `breathAmount(0.5) === 1`. Topic-level (real `three`, the real JSON): after `isolate('digestive')`, `animate('heartbeat', true) === true`, `isLayerOn('circulatory')` and `update(0.2) === true`; the heart anchor scale differs from 1 at some update during one second of 0.05 s steps; `animate('heartbeat', false)` returns the anchor scale to `(1,1,1)` and `update(0.1) === false`. Breathing: lungs scale above 1 at the mid-cycle update (2 s) and the diaphragm anchor y is below its start y; after stop both are exactly restored; `faster` halves the time to peak (peak after 1 s at tempo 2).
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement** `pulse.js`, register both modules in `createAnimationModules`, add the reveal prerequisites in the topic's `animate`.
- [ ] **Step 4: Run `npm test`.** Expected: all pass.
- [ ] **Step 5: Commit**: "Add heartbeat and breathing".

---

### Task 3: Particle engine, path direction audit, blood flow

**Files:**
- Create: `anim/streams.js`, `anim/flow.js`
- Modify: `anim/index.js`, `src/data/human-body.json` (`reverse` flags), `validate.js` (a path may have boolean `reverse`)
- Test: `solar-system/test/path-direction.test.js`, `solar-system/test/anim-flow.test.js`

**Interfaces:**
- Produces `anim/streams.js`:
  `createStreams(THREE, parent, specs, { radius = 1 }) -> { update(t), dispose(), count }` where each spec is `{ id, points: number[][], reverse?: boolean, count: number, speed: number, gap?: number, size: number, colour: string, offset?: number, isVisible: () => boolean }`. One `InstancedMesh` (sphere geometry, `MeshBasicMaterial`, per-instance colour) holds every particle; `update(t)` positions particle `i` of a spec at distance `d = (t*speed + (offset + i/count) * cycle) mod cycle` along a `CatmullRomCurve3` (`cycle = length + gap`); if `d > length` or `!isVisible()` the instance scale is 0; `reverse` walks the curve from the end. `dispose()` removes the mesh from `parent` and disposes geometry, material and the instance buffers.
- Produces `anim/flow.js`: `createBloodFlow(env) -> module` (id `blood-flow`). One spec per circulatory item with `gen.path`: colour `#ff5a4d` for an artery, `#5c8dff` for a vein (a vein is an item whose `gen.tint` is set; veins are the items tinted `#3d6fd8`), `count = max(2, round(length / 1.2))`, `speed = 3`, `gap = 0`, `size = max(0.05, path.radius * 0.9)`, `reverse = path.reverse === true`, `isVisible = () => layers.isItemVisible(item.id)`. Starting calls `layers.setLayer('circulatory', true)`, adds the streams to `root`; stopping disposes them (no mesh left in the scene).
- Data: paths whose points run against the flow gain `"reverse": true` (found by the audit below; expected at least `femoral-vein` and `iliac-veins`).

- [ ] **Step 1: Write the failing tests.** `path-direction.test.js` loads the real JSON, heart = `[0.3, 13.6, 0.4]`, and for each circulatory item with a path, honouring `reverse`: arteries (no tint) have the effective start closer to the heart than the effective end; veins have the effective end closer to the heart; fails listing offending ids. `anim-flow.test.js`: `createStreams` with one 2-point path of length 10, `count 2, speed 5, gap 0`: at `t=0` particle 0 is at distance 0 (plus offset 0) and at `t=1` it is 5 along; `reverse:true` starts at the far end; `isVisible` false gives scale 0; with `gap 10`, a particle at cycle position beyond the length has scale 0; `dispose` leaves `parent.children` without the mesh and disposes the geometry (listen for the `dispose` event). Topic: `animate('blood-flow', true)` turns the circulatory layer on after `isolate('skeletal')`, adds exactly one particle `InstancedMesh` to the world, `update` returns true; hiding the circulatory layer mid-run sets every particle scale to 0 on the next update; `animate('blood-flow', false)` leaves no particle mesh in the world and `update` false; start/stop 20 times leaves exactly 0 particle meshes.
- [ ] **Step 2: Run `npm test`.** Expected: `path-direction` FAILS naming the reversed vessels; the rest FAIL (module missing).
- [ ] **Step 3: Implement** `streams.js` and `flow.js`; add `"reverse": true` to the paths the audit names (edit the JSON by a small script, not by hand); allow `reverse` in the validator.
- [ ] **Step 4: Run `npm test`.** Expected: all pass, including the audit.
- [ ] **Step 5: Commit**: "Add the particle engine and blood flow".

---

### Task 4: Nerve signals

**Files:**
- Modify: `anim/flow.js`, `anim/index.js`, `src/data/human-body.json` (`reverse` flags)
- Test: additions to `solar-system/test/path-direction.test.js` and `solar-system/test/anim-flow.test.js`

**Interfaces:**
- Consumes: `createStreams` and the flow module pattern from Task 3.
- Produces `createNerveSignals(env) -> module` (id `nerve-signals`): one spec per nervous item with `gen.path`, colour `#ffe066`, `count = 2`, `speed = 7`, `gap = length * 1.5 + 2`, `size = max(0.06, path.radius * 1.6)`, `offset` = a deterministic value in [0,1) from the path id (string hash), `reverse = path.reverse === true`. Starting calls `layers.setLayer('nervous', true)`.
- Direction rule (test): origin of signals is the brain stem `[0.1, 17.8, -0.1]`; for each nervous path (honouring `reverse`) the effective end is farther from the origin than the effective start, except `optic-nerves`, whose effective end is nearer.

- [ ] **Step 1: Write the failing tests.** The direction test above (list offenders); a nerve spec's particle is hidden (scale 0) for part of the cycle and visible for part (sample 40 times over one cycle: both states occur); the deterministic offset gives the same value twice and different values for two different ids; `animate('nerve-signals', true)` after `isolate('digestive')` turns the nervous layer on and adds one particle mesh; stop removes it; blood flow and nerve signals can run together (two meshes), stopping one leaves the other running.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement** the module; fix reversed nerves with `reverse: true` via script.
- [ ] **Step 4: Run `npm test`.** Expected: all pass.
- [ ] **Step 5: Commit**: "Add nerve signals".

---

### Task 5: Joint hierarchy in the data

**Files:**
- Modify: `src/data/human-body.json` (via a script), `validate.js`
- Test: additions to `solar-system/test/human-body-data.test.js`

**Interfaces:**
- Each of the nine `joints[]` entries gains `parent` (a joint id or `null`), `paired` (boolean: acts on one side at a time) and `moves` (skeletal item ids that rotate with the joint, including the markers of child joints). Hierarchy: `spine-joint` (no parent, unpaired); `neck-joint` (parent spine, unpaired); `jaw-joint` (parent neck, unpaired: it moves both sides together); `shoulder-joint` (parent spine, paired); `elbow-joint` (parent shoulder, paired); `wrist-joint` (parent elbow, paired); `hip-joint` (no parent, paired); `knee-joint` (parent hip, paired); `ankle-joint` (parent knee, paired).
- Chains (`moves`): wrist: `carpals`, `metacarpals`, `finger-bones`. Elbow: `radius`, `ulna`, `wrist-joint` marker plus the wrist chain. Shoulder: `humerus`, `elbow-joint` plus the elbow chain. Ankle: `tarsals`, `calcaneus`, `metatarsals`, `toe-bones`. Knee: `patella`, `tibia`, `fibula`, `ankle-joint` plus the ankle chain. Hip: `femur`, `knee-joint` plus the knee chain. Jaw: `mandible`. Neck: `skull`, `maxilla`, `zygomatic`, `ear-ossicles`, `hyoid`, `atlas-axis`, `jaw-joint` plus the jaw chain. Spine: `thoracic-vertebrae`, `cervical-vertebrae`, `ribs`, `costal-cartilage`, `sternum`, `clavicle`, `scapula`, `neck-joint`, `shoulder-joint` plus the neck and shoulder chains (so the arms and head follow the trunk).
- Validator rules: `parent` is null or a known joint and the hierarchy has no cycle; every `moves` id is a skeletal item; a joint's `moves` contains every child joint's `moves` and the child's own marker id; a paired joint's moves are all `gen.mirror` items.

- [ ] **Step 1: Write the failing tests** in `human-body-data.test.js`: all nine joints have `moves` (non-empty array), `paired` (boolean) and `parent`; the real data validates; and validator rejection tests, each with a one-line mutated copy of the data: a cycle (`neck` parent `jaw`), a `moves` id that does not exist, a parent missing a child's bone, a paired joint listing the non-mirrored `skull`.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement** the validator rules and add the fields to the data with a generator script (kept in the scratchpad, not the repo; the JSON is the source of truth).
- [ ] **Step 4: Run `npm test`.** Expected: all pass.
- [ ] **Step 5: Commit**: "Add the joint hierarchy to the body data".

---

### Task 6: Joint movement

**Files:**
- Create: `anim/joints.js`
- Modify: `anim/index.js`, `index.js` (record `parts`, pose-mode layer handling, `joint()`), `src/main.js` (`window.solar.joint`)
- Test: `solar-system/test/anim-joints.test.js`

**Interfaces:**
- Consumes: Task 5 data; `parts` (Map item id to `{ left: Object3D, right: Object3D | null }`: `left` is the built object (patient's left, +x), `right` is the mirrored twin group (scaled -1 in x) or null for a non-mirrored item). `buildItem` in `index.js` records it.
- Produces `anim/joints.js`:
  `createJointRig(THREE, data, parts) -> { setAngle(id, side, deg): number, angle(id, side): number, reset(): void, isRest(): boolean }`. `setAngle` clamps to the joint's `rangeDeg` and returns the applied angle; `side` is `'left' | 'right' | 'both'` and is ignored for an unpaired joint. Algorithm: for each (item, group) the transform is the product, root joint first, of per-joint factors `T(p) * R(axis, angle) * T(-p)` for every joint whose `moves` contains the item (rest-pose pivot `p`); on the left group every factor is `F`; on the right group (the mirrored twin, `S = scale(-1,1,1)`) a paired joint contributes `F` and an unpaired joint contributes `S * F * S`. Groups get `matrixAutoUpdate = false` and the product as `matrix`; `reset()` restores identity and `matrixAutoUpdate = true`.
  `createJoints(env, rig) -> module` (id `joints`, loops a demo through the joints: each joint, `both` sides, flexes to 50 percent of its upper range and returns over 2.4 s, in the order spine, neck, jaw, shoulder, elbow, wrist, hip, knee, ankle) with an extra `bend(id, side): boolean` (one flex and return over 2 s, uses its own tween list, works while the demo is off) and `isBusy()`.
- Topic: `joint(id, side = 'both') -> boolean` (false for an unknown joint id, accepts the bare word such as `elbow` as well as `elbow-joint`). Pose mode: the first time a bend or the demo starts, remember which systems are on, then `layers.isolate('skeletal')` (panel synced); when no tween is running and the demo is off and the rig `isRest()`, restore the remembered layers. If the user changes layers (`setLayer`, `isolate` or Show all through the panel or voice) while pose mode is active, cancel the pending restore. `reset()` and `dispose()` call `rig.reset()`. When a part that moves is selected, the info card is cleared at the start of pose mode (call `ui.hideInfo()`), which keeps the selection state consistent.
- Shell: `window.solar.joint(id, side) -> boolean` sets `dirty`.

- [ ] **Step 1: Write the failing tests** (real `three`, real JSON, `topic.animate`/`topic.joint`, world matrices via `updateMatrixWorld(true)`):
  `setAngle('elbow-joint','left',90)` returns 90 and moves the left `radius` and `ulna` groups but not the right ones; the left `humerus` does not move; `setAngle('knee-joint','both',999)` returns 135 and `-50` for the shoulder returns -50 but `-200` returns -60; the world position of the left hand `metacarpals` after elbow 90 equals the rest position rotated 90 degrees about the elbow pivot axis x (within 1e-6); shoulder 90 plus elbow 90 composes (the hand is where the product predicts); a neck turn of 40 degrees moves the left and right `zygomatic` by the same world rotation about y through the neck pivot (the mirrored-conjugation case); `reset()` and stopping leave every group's `matrix` identity and `matrixAutoUpdate` true. Topic: after `isolate('muscular')`, `joint('elbow','right') === true` leaves only the skeletal layer on during the bend and restores muscular after the bend finishes (advance `update` in 0.1 s steps to 3 s); changing a layer mid-bend (`setLayer('nervous', true)`) means the original layers are NOT restored afterwards; `joint('nope') === false`; `animate('joints', true)` returns true, `update` true for 12 s of steps, and `animate('joints', false)` restores everything and makes `update` false; selecting `humerus` then `joint('shoulder')` calls `ui.hideInfo` once (stub `ui`).
- [ ] **Step 2: Run `npm test`.** Expected: FAIL.
- [ ] **Step 3: Implement** the rig, module, pose mode, `joint()` and `window.solar.joint`.
- [ ] **Step 4: Run `npm test` and `npm run build`.** Expected: all pass.
- [ ] **Step 5: Commit**: "Add joint movement".

---

### Task 7: Voice commands and client actions

**Files:**
- Modify: `voice-server/topics/human_body.py`, `voice-server/tests/test_human_body.py`, `solar-system/src/voice.js`
- Test: `voice-server/tests/test_human_body.py`

**Interfaces:**
- Produces in `human_body.py`: `ANIMATIONS` (the five ids with spoken aliases), action validators `animate` (`id` in ANIMATIONS or `all`; `all` only with `on` false; `on` a bool), `joint` (`id` a joint id from the data, `side` in `left/right/both`, default both), `tempo` (`direction` in `up/down`), registered in `TOPIC.actions`; `rules()` checks animation commands BEFORE the system rules; `intent_hints` add the three new actions.
- Spoken aliases: heartbeat: `heartbeat`, `heart beat`, `heart beating`, `heart pumping`; breathing: `breathing`, `breathe`, `breath`, `inhale`; blood-flow: `blood flow`, `blood flowing`, `blood circulation`, `circulate`; nerve-signals: `nerve signals`, `nerve signal`, `nerve impulses`, `signals`; joints: `joints moving`, `move the joints`, `joint movement`, `joint animation`.
- Start verbs: `start`, `show`, `play`, `begin`, `animate`, `make`, `turn on`, `let me see`, or the bare alias; "make the heart beat" starts the heartbeat. Stop: `stop`, `stop all`, `stop everything`, `pause`, `freeze`, `enough` give `animate {id:'all', on:false}`; `stop <alias>` stops just that one. `faster`, `speed up`, `quicker` give `tempo up`; `slower`, `slow down` give `tempo down`.
- Joint phrases: verbs `bend`, `flex`, `move`, `raise`, `lift`, `swing`, `straighten` with a joint word (`shoulder`, `elbow`, `wrist`, `hip`, `knee`, `ankle`, `neck`, `spine`, `back`, `jaw`; `arm` means shoulder, `leg` means hip); `nod`, `turn my head`, `turn the head` mean neck; `open the mouth` and `open the jaw` mean jaw. Side from `left`/`right` in the sentence, else `both`.
- `voice.js` `runAction`: `animate` with `id === 'all'` calls `window.solar.stopAnimations()` (a hook added to `main.js` in this task, returning true), otherwise `window.solar.animate(args.id, args.on === true)`; `joint` calls `window.solar.joint(id, side)`; `tempo` calls `window.solar.tempo(direction)`.

- [ ] **Step 1: Write the failing rows** in `test_human_body.py` (same `ask`, `first` helpers): "start the heartbeat" and "make the heart beat" give `animate heartbeat True`; "show breathing" gives `animate breathing True` while "show the respiratory system" still gives `isolate respiratory`; "show blood flow", "show the nerve signals", "move the joints" give their `animate ... True`; "stop" , "stop everything" and "pause" give `animate all False` and "stop the heartbeat" gives `animate heartbeat False`; "faster" and "slow down" give `tempo up` / `tempo down`; "bend the right elbow" gives `joint elbow-joint right`, "bend the knee" gives `joint knee-joint both`, "raise the left arm" gives `joint shoulder-joint left`, "nod" gives `joint neck-joint both`; collisions: "show the heart" still selects `heart`, "where is the knee" still selects `knee-joint`, "show the knee" still selects it, "where is the heartbeat" does not start an animation, "tell me about breathing" explains (does not animate: not a start verb); validators: `animate {id:'all', on:True}` rejected, `animate {id:'x', on:True}` rejected, `joint {id:'elbow-joint', side:'up'}` rejected, `tempo {direction:'sideways'}` rejected, all three rejected for the solar system; `tests/test_navigation.py` and the other Python tests stay green; the spoken answers contain none of the forbidden words.
- [ ] **Step 2: Run `cd voice-server && .venv\Scripts\python.exe -I tests/test_human_body.py`.** Expected: FAIL.
- [ ] **Step 3: Implement** the aliases, rules (animation block first), validators, hints and the `voice.js` cases (plus `stopAnimations` hook in `main.js`).
- [ ] **Step 4: Run all six Python test files and `npm test`.** Expected: all pass.
- [ ] **Step 5: Commit**: "Add animation voice commands".

---

### Task 8: Go live

**Files:**
- Modify: `solar-system/README.md`, `voice-server/README.md`, `README.md`, `src/style.css` (only if the browser check finds clipping)
- Test: end-to-end browser check (throwaway driver), full suites

- [ ] **Step 1: Docs.** Add the animations to the body section of `solar-system/README.md` (the five switches, tempo, `window.solar.animate/joint/tempo/stopAnimations`, "nothing moves until asked", joint pose mode isolates the skeleton), the voice list in `voice-server/README.md`, and move animation from "Next" to "Done" in the top README, keeping the "not yet tried on real hardware" line for AR and microphone.
- [ ] **Step 2: Run the full suites.** `cd solar-system && npm test && npm run build`, then the six Python test files. Expected: all pass.
- [ ] **Step 3: Browser check** (headless Edge over CDP, a scratch voice server on its own port with a throwaway memory DB, Vite on port 5173 because the voice server only allows that origin list; stop only processes you started, by pid): open the body from the landing by voice; nothing moves on open (two screenshots 1 s apart are identical); "start the heartbeat" turns the circulatory layer on and the heart screenshot differs; "show breathing", "show blood flow", "show the nerve signals" each change the frame and each leaves 0 JS errors; "stop" returns to identical frames (idle); "bend the right elbow" shows only the skeleton then restores layers; `faster` changes the tempo button text; 390x800 and 844x390: the animation strip stays inside the viewport; "main menu" then reopen has no animation running. State plainly what was not driven (microphone, AR on a device or headset, real touch).
- [ ] **Step 4: Commit** the docs: "Document the Human Body animations".

---

## Self-review (done)

- **Spec coverage:** heartbeat and breathing (Task 2), blood flow (3), nerve signals (4), joint and skeleton movement with the muscular layer out of the way (5, 6), voice actions `animate` and `joint` plus tempo (7), opt-in only, AR for free (the loop already runs there; Task 8 notes it untested on device), reduced motion (Task 1), reset and leave cleanup (Tasks 1 to 6).
- **Cut or changed from the design:** the design says "four animations"; heartbeat and breathing are two switches, so there are five ids. No per-joint sliders (as the design says). Selection during joint movement keeps the anchor at the rest pose, so a moving selected bone's camera follow and label use the rest position (known limit, ledgered by the executor if it matters in the browser check).
- **Type consistency:** module shape, `animate/isAnimating/tempo/stopAnimations/joint` names, the five ids and the three action payloads are the same in every task that uses them.
- **Review Focus** lines name the task holding each test.
