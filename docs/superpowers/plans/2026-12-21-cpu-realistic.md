# CPU Realistic Pass Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the CPU topic into a labelled, hoverable, explodable, realistic-looking CPU on an integrated motherboard with every CPU component (about 65 parts, 8 layers).

**Architecture:** Keep the generated-shapes topic in `solar-system/src/topics/cpu/`. Add two shape kinds (`cyl`, `composite`) so complex board parts are built from primitives; grow `cpu.json` to about 65 parts; add a pure label-placement module used by the shell; add hover/selection highlight, a route highlight for buses, an Explode slider and canvas-drawn textures. Animations are rewired onto the new parts and traces.

**Tech Stack:** Three.js (incl. `three/examples/jsm/environments/RoomEnvironment.js`), Vite, `node --test`; Python voice server.

**Spec:** `docs/superpowers/specs/2026-12-21-cpu-realistic-design.md` (builds on `2026-12-18-cpu-topic-design.md`).

## Global Constraints

- Everything generated in code: no downloaded models, textures, logos or brand names (validator already forbids brand words).
- Lessons stay accurate and beginner-level; each part has 2 to 4 facts; the model notes still say it is schematic.
- Budget: under 150,000 triangles with every layer on (the existing test must keep passing); smooth on phones.
- Animations run only when asked; `topic.update(dt)` returns false when nothing changes (idle stays idle).
- Do not break the Solar System topic, the landing, or the voice protocol (`layer`, `isolate`, `animate`, `tempo` actions).
- Coordinates: board in the x-z plane at y = 0, +x right, +y up, +z towards the viewer; board 60 by 40 units; chip centred at the origin.
- Layers (ids, in panel order): `package`, `cores`, `core-internals`, `cache`, `memory`, `io`, `power-clock`, `cooling`.
- Front-end tests: `cd solar-system && npm test`; Python: `cd voice-server && .venv/Scripts/python.exe -I tests/<file>.py`.
- Commit by explicit path; end commit messages with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Labels never overlap and never show for parts that are hidden (layer off, or under a closed lid); with 65 parts the zoomed-out view still reads. (Task 5.)
2. Hover and click highlights are removed when the pointer leaves, the part is deselected, a layer hides the part, the topic is disposed, or the lid closes. (Task 6.)
3. Explode at any value then reset, topic switch, or AR leaves every part at its home position; picking and labels follow exploded parts. (Task 7.)
4. Voice: new part names ("fpu", "branch predictor", "pcie", "chipset", "bios", "battery", "heatsink", "fan", "the bus") do not hijack ordinary sentences or the old animation phrases; "show the fan" selects the part and never starts an animation. (Task 9.)
5. Triangle count and frame cost with every layer and the cooler on stay inside budget; textures are disposed on topic switch. (Task 10.)

---

### Task 1: Shape toolkit (`cyl`, `composite`, bevelled slab)

**Files:** Modify `solar-system/src/topics/cpu/shapes.js`, `validate.js`. Test: `solar-system/test/cpu-shapes.test.js`.

**Interfaces:**
- Produces: `gen.shape` values `cyl` (`pos`, `radius`, `height`, optional `axis: 'y'|'x'|'z'`, default `'y'`), `composite` (`pos`, `items: [{shape, ...spec, role?}]` where each item is a `box`, `cyl` or `grid` whose `pos` is relative to the composite's `pos`; `role` is a colour key from `ROLES`).
- Produces: `export const ROLES` in `shapes.js` mapping role names (`copper`, `gold`, `black-chip`, `silver`, `plastic`, `pcb`, `ceramic`, `heatsink`) to `{ color, metalness, roughness }`; a part's `gen.role` or an item's `role` picks one, otherwise the layer colour is used as today.
- Produces: `SHAPES` in `validate.js` gains the two kinds with their required fields; `composite` is valid only when every item is valid and not itself a composite.

- [ ] **Step 1: Failing tests** in `cpu-shapes.test.js`: `createShapes(THREE, data).build(item)` for a `cyl` returns a mesh whose bounding box matches radius and height; a `composite` with a box and a cylinder returns one Object3D with two meshes, positioned relative to `pos`; an unknown `role` throws; `validateCpu` reports a composite item missing `size`, a nested composite, and a `cyl` with no `radius`.
- [ ] **Step 2:** `npm test` fails (unknown shape).
- [ ] **Step 3:** Implement in `shapes.js` (one `CylinderGeometry`, oriented by `axis`; composite builds items with the same helpers and merges their disposables) and extend `validate.js`.
- [ ] **Step 4:** `npm test` passes. **Step 5:** Commit "Add cylinder and composite shapes".

### Task 2: Data v2, part 1: layers, motherboard and package

**Files:** Modify `solar-system/src/data/cpu.json`; create `solar-system/scripts/build-cpu-data.mjs` (the generator that writes `cpu.json`, so large data edits stay reviewable; run it with `node scripts/build-cpu-data.mjs src/data/cpu.json`); modify `validate.js` (`REQUIRED_IDS`), `test/cpu-data.test.js`.

**Interfaces:**
- Produces: the 8 layers (ids above; `name`, `aliases`, `summary`, `facts`, `colour`). Names: Package, Cores, Core internals, Cache, Memory and buses, I/O, Power and clock, Cooling.
- Produces part ids (each `{id, name, type, systems[], aliases[], summary, facts[2–4], stats{}, sizeMm, gen}`), layer in brackets:
  - board and package: `motherboard`, `socket`, `retention-lever`, `substrate`, `thermal-paste`, `lid`, `pins`, `die` (package); `decoupling-caps`, `vrm-mosfets`, `vrm-chokes`, `vrm-caps`, `vrm-heatsink`, `cpu-power-8pin`, `atx-24pin`, `battery`, `clock` (power-clock); `ram-slot-1`..`ram-slot-4`, `ram`, `ram-2` (memory); `pcie-x16`, `pcie-x1`, `m2-slot`, `sata-ports`, `chipset`, `chipset-heatsink`, `bios-chip`, `rear-io`, `front-panel-header` (io); `fan-header` (cooling).
  - traces (new `paths` plus parts using `trace`): `memory-bus` (memory), `pcie-bus`, `chipset-link`, `m2-bus` (io), `power-delivery`, `clock-tree` (power-clock).
- Layout: board 60 by 40 at y 0; socket centred at origin (22 by 22); RAM slots at x +18 to +27 (four, 3 apart, z 0, standing 1 unit tall, `ram` in slot 1 and `ram-2` in slot 3); VRM block at x -24 to -14, z -12 to +12; 8-pin power at (-18, 0.5, -17); PCIe x16 at z +14 spanning x -20 to +8, x1 at z +10 from x -26 to -18; M.2 at (6, 0.3, 8); chipset at (14, 0.4, 12) with heatsink over it; SATA at (24, 0.5, 15); rear I/O at x -29 (left edge); 24-pin at (28, 0.6, -2) rotated along z. Everything stays inside x ±30, z ±20.
- Consumes: Task 1 shapes. Existing ids (`alu`, `core-0`..`core-3`, `l1-cache`, `l3-cache`, ...) are written by Task 3, not removed here; until then the validator's `REQUIRED_IDS` lists only this task's ids plus the old die ids.

- [ ] **Step 1: Failing tests:** `cpu-data.test.js` asserts the 8 layer ids in order, every id above present, each layer has at least 2 parts, every `systems` entry exists, every part sits inside the board footprint (compute from `gen.pos`/`size`), and the old validator tests still pass.
- [ ] **Step 2:** `npm test` fails. **Step 3:** Write the generator and regenerate `cpu.json` (keep existing die parts as they are; fix their `systems` to the new layer ids). Lessons: accurate, short, beginner level (for example the retention lever clamps the chip into the socket; the chipset links slower devices to the CPU).
- [ ] **Step 4:** `npm test` passes (topic tests that listed 5 layers are updated in Task 4). **Step 5:** Commit "Add the motherboard and package parts".

### Task 3: Data v2, part 2: die, cores and shared blocks

**Files:** Modify `scripts/build-cpu-data.mjs`, regenerate `cpu.json`; modify `validate.js`, `test/cpu-data.test.js`.

**Interfaces:**
- Produces: core-internal parts for **core 0 only** (layer `core-internals`, also `cores` as second layer where noted): `fetch-unit`, `branch-predictor`, `instruction-decoder`, `uop-cache`, `rename`, `scheduler`, `reorder-buffer`, `alu`, `fpu`, `vector-unit`, `agu`, `load-store`, `registers`, `control-unit`, `program-counter`, `l1i-cache` and `l1-cache` (cache layer, L1 data), `l2-cache` (cache), `tlb`. Core 0's footprint is enlarged to 8 by 6 units so they fit.
- Produces: `core-1`, `core-2`, `core-3` as plain core blocks with a `decor: 'core-internals'` flag: the topic draws the same internal layout as non-pickable decoration (Task 4); tapping selects the core. The lesson text says all four cores are identical.
- Produces shared die parts: `l3-cache`, `ring-interconnect` (cores), `memory-controller`, `memory-phy` (memory), `pcie-controller`, `system-agent`, `thermal-sensors`, `integrated-graphics` (io), `power-management` (power-clock), `pll` (power-clock). Parts under the lid carry `under: 'lid'` (replaces the old position-based guess).
- Layout: die 20 by 14 at y 0.8 to 0.95, enlarged so everything fits; cores in a 2 by 2 grid on the left 60%; L3 along the bottom; right column holds the memory controller and PHY, system agent, PCIe controller, PMU, graphics, sensors, PLL. Parts under the lid stay below y 1.2.
- Superlatives data for voice (Task 9): `l1-cache` fastest, `l3-cache` largest.

- [ ] **Step 1: Failing tests:** every id above present; total parts between 60 and 70; parts with `under: 'lid'` all have top y below the lid bottom (1.2); no two pickable parts' footprints overlap by more than a tiny epsilon (box-box test in x-z at the same y level); facts accurate-looking (2–4 each) and brand-free (validator).
- [ ] **Step 2:** fails. **Step 3:** extend the generator and regenerate. **Step 4:** passes. **Step 5:** Commit "Add the die, core and shared-block parts".

### Task 4: Topic rebuild on the new data

**Files:** Modify `solar-system/src/topics/cpu/index.js`, `shapes.js` (decoration helper), `anim.js` (ids only, see Task 8); tests `cpu-topic.test.js`, `cpu-anim.test.js` updated.

**Interfaces:**
- Produces: `DEFAULT_LAYERS` is all 8 ids. `underLid` is built from `under === 'lid'`. Decorative internals for cores 1–3: `shapes.decorate(item) → Object3D` returns an `InstancedMesh` (non-pickable, `userData.partId` absent) copying core 0's internal layout translated to that core; it is a child of the core's anchor and shown with it.
- Produces: `topic.bodies[].radius` computed as before; `focusDistance` unchanged.
- Consumes: Tasks 1 to 3 data and shapes.

- [ ] **Step 1: Failing tests:** all 8 layers on at open; every built part inside the board; `pick` over core 1's interior returns `'core-1'`, never an id of core 0's internals; `isolate('core-internals')` opens the lid and shows only those parts; `reveal('fpu')` opens the lid; triangle budget test still under 150,000; dispose twice leaves the same child counts.
- [ ] **Step 2:** fails. **Step 3:** implement. **Step 4:** `npm test` and `npm run build` pass. **Step 5:** Commit "Rebuild the CPU scene on the full part list".

### Task 5: Labels

**Files:** Create `solar-system/src/labels.js`; modify `solar-system/src/main.js`, `solar-system/src/style.css`, `solar-system/src/topic-hooks.js`; test `solar-system/test/labels.test.js`.

**Interfaces:**
- Produces: `export function placeLabels(candidates, viewport, { maxLabels = 40, gap = 4 } = {}) → Map<id, { x, y, dx, dy }>` — candidates are `{ id, x, y, w, h, priority, selected? }` in screen pixels; higher priority wins; selected labels always shown; a label whose rectangle (plus `gap`) overlaps an already placed one is moved up to 3 slots (above, below, right) with a leader offset `dx, dy`, otherwise dropped; labels outside the viewport are dropped.
- Produces: topic hook `labelInfo(body, camera) → { show: boolean, priority: number } | null` (optional). Without it the shell behaves as today (`labels: 'selected'` or all). `topic-hooks.js` gains `labelState(topic, body, selected, camera)` combining the two.
- Consumes: CPU topic implements `labelInfo`: hidden when its layer is off or it is under a closed lid; `priority` from part size; minor parts (`label: 'near'` in data, set for core internals and small board parts) only when the camera is within 30 units of the part.

- [ ] **Step 1: Failing tests:** `placeLabels` keeps the high-priority one of two overlapping labels or moves the lower one; selected always wins; off-screen dropped; never exceeds `maxLabels`; no two placed rectangles overlap (property check over 200 random candidates); `labelState` for a topic with and without `labelInfo`.
- [ ] **Step 2:** fails. **Step 3:** implement `labels.js` (pure), hook it into the frame loop in `main.js` (project each body, call `placeLabels`, set transforms; draw a thin leader line element when `dx, dy` are non-zero), style `.label`/`.leader` in `style.css`, and implement `labelInfo` in `topics/cpu/index.js` with the `label` field in the data. **Step 4:** `npm test`, `npm run build`. **Step 5:** Commit "Label every visible part without overlap".

### Task 6: Hover, selection outline and route highlight

**Files:** Modify `topics/cpu/index.js`, `main.js`, `topic-hooks.js`; create `topics/cpu/highlight.js`; tests `cpu-highlight.test.js`.

**Interfaces:**
- Produces: topic hooks `hover(id | null)` and `setSelected(id | null)` (optional; shell calls `hover` from its pointer-move handler and `setSelected` from `select`/`clearSelection`). `createHighlight({ THREE, root, anchors, materialOf })` returns `{ hover(id), select(id), clear(), dispose() }`; hover raises emissive a little and shows a thin `EdgesGeometry` outline; select shows a stronger outline. Both are removed by `clear()`.
- Produces: `ROUTES` in `topics/cpu/index.js` mapping a trace or bus part id to the part ids it connects (`memory-bus` → `memory-controller`, `ram`; `pcie-bus` → `pcie-controller`, `pcie-x16`; `chipset-link` → `system-agent`, `chipset`; `m2-bus` → `m2-slot`, `pcie-controller`; `power-delivery` → `vrm-mosfets`, `socket`); selecting a route glows the trace and its endpoints.

- [ ] **Step 1: Failing tests:** hover then hover(null) leaves materials and child counts as before; select a part then select another leaves one outline; hiding the part's layer clears its outline; selecting `memory-bus` marks `memory-controller` and `ram` highlighted; `dispose()` removes all outlines.
- [ ] **Step 2:** fails. **Step 3:** implement and wire the shell hooks (`pointermove` already calls `pickBody`; pass the id to `topic.hover?.(id)`). **Step 4:** tests and build pass. **Step 5:** Commit "Highlight hovered, selected and routed parts".

### Task 7: Explode slider

**Files:** Modify `topics/cpu/index.js`, `shared/panel.js` (optional `slider` row), `style.css`; test `cpu-explode.test.js`.

**Interfaces:**
- Produces: `topic.setExplode(v: number 0..1)`, `topic.explode()` getter; `buildPanel(..., { slider: { label, onInput } })` adds a range input (`input[type=range]`, `data-slider`) with `sync` support (`panel.syncSlider(v)`).
- Explode rule: `lid` rises by `v * 14`, `thermal-paste` by `v * 11`, `die` and everything `under: 'lid'` by `v * 7`, `substrate` by `v * 3`, `heatsink`/`fan` (if built) by `v * 24`; offsets are applied to the part anchors' `position.y` (home y stored once). Setting `v > 0.02` forces the lid open; `reset()` sets 0.

- [ ] **Step 1: Failing tests:** `setExplode(1)` raises the lid anchor by 14 and the die by 7; `setExplode(0)` restores exact home positions; `reset()`, `dispose()` and a second open leave homes intact; picking at the die footprint reaches the exploded die; the panel renders one slider and calls back.
- [ ] **Step 2:** fails. **Step 3:** implement. **Step 4:** pass. **Step 5:** Commit "Add the Explode slider".

### Task 8: Animations on the full model

**Files:** Modify `topics/cpu/anim.js`, `index.js`; test `cpu-anim.test.js`.

**Interfaces:**
- `stageAt`, `tickAt`, `cacheProgress`, `CPU_ANIMATIONS` keep their signatures. Stages still 1.0 s each.
- Fetch path follows the traces: RAM → `memory-bus` → `memory-phy`/`memory-controller` → `ring-interconnect` → `l3-cache` → `l2-cache` → `l1i-cache` → `fetch-unit`; decode stage `fetch-unit` → `instruction-decoder` (via `branch-predictor` glow); execute stage `scheduler` → `alu` (or `fpu`) with `reorder-buffer` glow; write-back `alu` → `registers`. Each stage shows a caption through `ui.showCaption?.(text)` ("Fetch: RAM to L3", "Decode", "Execute in the ALU", "Write the result back"); `ui.showCaption` is optional and cleared on stop.
- Pulses get trails (`trail: 4`). `prerequisites` turn on `package`, `cores`, `core-internals`, `cache`, `memory`.
- A new `pcie`/`storage` animation is **not** added; route highlight (Task 6) covers buses.

- [ ] **Step 1: Failing tests:** every part id the animations glow exists in `cpu.json`; the fetch stage lights `l1i-cache` before `fetch-unit`; captions change with the stage and clear on stop; the animation turns on `core-internals`; existing idle, restore-glow and dispose tests pass.
- [ ] **Step 2:** fails. **Step 3:** implement. **Step 4:** pass. **Step 5:** Commit "Run the animations on the full part list".

### Task 9: Voice for the new parts

**Files:** Modify `voice-server/topics/cpu.py`, `voice-server/tests/test_cpu.py`; data aliases come from Tasks 2 and 3.

**Interfaces:**
- Layer forms for the 3 new layers (`core internals`, `i/o` as "io"/"input output", `cooling`) work with the existing show/hide/isolate rules. Superlatives: fastest cache is `l1-cache`, biggest is `l3-cache`, "biggest part" is not answered.
- Animation phrases stay exactly as today and must remain whole-sentence commands (see `_animation_command`).

- [ ] **Step 1: Failing rows in `test_cpu.py`:** "what does the FPU do", "what is branch prediction" → select `branch-predictor`; "where is the chipset", "tell me about the BIOS", "show the battery", "show the fan", "show the heatsink" → select the part; "show the cooling" → isolate `cooling`; "hide the I/O" → layer `io` false; "show the core internals" → isolate; "what does the PCIe slot do"; none of "my computer is slow", "the fan is loud", "why is the bus slow" produce animate/layer/isolate/tempo actions; every old row still passes.
- [ ] **Step 2:** fails. **Step 3:** adjust forms and collision guards in `cpu.py` (system alias lists come from the data). **Step 4:** run `test_cpu`, `test_navigation`, `test_lesson_rules`, `test_topics`, `test_topic_routing`, `test_memory`. **Step 5:** Commit "Teach the voice the new CPU parts".

### Task 10: Realistic materials, textures, shadows and the Cooler

**Files:** Create `topics/cpu/textures.js`; modify `shapes.js`, `index.js`, `shared/panel.js` (toggle row), `style.css`; tests `cpu-textures.test.js`, update triangle test.

**Interfaces:**
- Produces: `createTextures(THREE, doc?) → { board, die, lidBrushed, copperDetail, dispose() }`; each is a `CanvasTexture` drawn procedurally (board: dark green with copper trace pattern and solder pads; die: dark silicon with a grid of metal-layer rectangles; lid: fine brushed lines; all seamless-enough at the sizes used). When `document` is missing (node tests) it returns small 1-pixel `DataTexture`s so tests run.
- Produces: environment lighting: `scene.environment` from `PMREMGenerator` + `RoomEnvironment`, created on open when `renderer` is passed in the env, restored (and disposed) on dispose; skipped when `renderer` is absent. Shadows: directional light casts, board receives, parts cast; shadow map 1024.
- Produces: Cooler toggle: parts `heatsink` and `fan` (layer `cooling`, built from `composite` fins and a ring fan, initially hidden: the layer `cooling` is **off** by default) sit on the lid; `DEFAULT_LAYERS` therefore excludes `cooling`; a panel toggle "Cooler" calls `setLayer('cooling', v)`. Explode lifts them (Task 7). `fan` spins only while the clock animation runs (no idle redraw).
- `textures.dispose()` is called from topic `dispose()`; tests count disposed textures.

- [ ] **Step 1: Failing tests:** `createTextures` in node returns the 4 textures and disposes them all; the board material has a `map`; `renderer`-less open still works; triangles with every layer and the cooler on are below 150,000; dispose twice leaves counts and `scene.environment` as before.
- [ ] **Step 2:** fails. **Step 3:** implement. **Step 4:** tests and build pass. **Step 5:** Commit "Add realistic materials and the cooler".

### Task 11: Docs and closing check

**Files:** `solar-system/README.md`, `README.md`, `voice-server/README.md`, `docs/phone-test-checklist.md`.

- [ ] **Step 1:** Update the docs (part count, layers, labels, Explode, Cooler, route highlight, new voice phrases, phone checks).
- [ ] **Step 2:** All suites and the build green.
- [ ] **Step 3:** Real-browser check (headless Edge with remote debugging on a temp profile in the scratchpad, Vite on 5173; stop only what you start, by port or pid): screenshots of the closed view with labels, zoomed die with internal labels, Explode at 1, hover on a part, the Cooler on, one frame of each animation, a bus route highlight; switch CPU → Solar System → CPU three times with 0 JS errors; idle frames identical in the 3D area. View the screenshots and describe plainly what looks right and wrong, and fix what is clearly broken before finishing.
- [ ] **Step 4:** Commit "Document the realistic CPU pass". State plainly what was not tested (phone, microphone, AR on a device).
