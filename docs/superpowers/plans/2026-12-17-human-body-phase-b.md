# Human Body Topic (Phase B: static body) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Human Body topic to the app: the whole body as ten toggleable system layers generated in Three.js code, selectable parts with facts, voice control by system and part, and AR placement. No animation yet (Phase C).

**Architecture:** The topic follows the existing topic pattern (lesson JSON + front-end scene module + Python rules module). A small set of optional shell hooks (`pick`, `reveal`, `labels`, `reset`, a topic panel and an info helper) lets a topic whose parts are lazily built, grouped and mostly hidden plug into the unchanged shell. Each system has one generator module; a layer manager builds a system's meshes the first time it is shown. The Python topic adds two actions, `layer` and `isolate`, through a generic per-topic action table.

**Tech Stack:** Three.js + Vite (existing), `node --test`, Python voice server (existing). No new runtime dependencies.

**Spec:** `docs/superpowers/specs/2026-12-17-human-body-topic-design.md` (Phase B). Landing page and topic registry already exist on `main`.

**Branch:** work on `human-body-topic`, cut from `main`.

## Global Constraints

- Anatomy is generated in code: no model files, textures or third-party assets (spec Goals, Non-goals). The scene says it is schematic.
- No new runtime dependencies. Everything stays local.
- Systems (exact ids): `skeletal`, `muscular`, `nervous`, `circulatory`, `respiratory`, `digestive`, `urinary`, `endocrine`, `lymphatic`, `integumentary`.
- Total selectable items: 150 to 250 (spec Goals). Items may belong to several systems; the first listed system is the item's home.
- No medical advice or diagnosis content: item text must not contain `diagnos`, `treat`, `cure`, `symptom`, `disease` or `medicine`.
- Voice actions stay whitelisted and validated against the active topic. New actions in this phase: `layer`, `isolate`. (`animate`, `joint` belong to Phase C.)
- The skin shell is never raycast; only items in visible layers are selectable (spec Design notes).
- Performance (spec Constraints): generate a system's meshes only when its layer is first shown; reuse geometry; instance repeated parts. With every layer built the scene stays at or under 900 meshes.
- Solar-system behaviour, data and voice answers are unchanged (spec Anti-goals); its 5 Python test files and `npm test` stay green throughout.
- Item ids must be unique across all topics (memory stores bare ids).
- Body size and orientation: the body stands on y=0, is 20 units tall (1 unit is about 8.75 cm), faces +z, and the patient's left is +x. Body AR scale is 0.05 (20 units is 1 m).

## Shared interfaces (used by several tasks)

Data file `solar-system/src/data/human-body.json`:

```
{ "title": "The Human Body", "notes": "Schematic anatomy ... NOT medically accurate.",
  "systems": [{ "id", "name", "aliases": [str], "summary": str, "facts": [str], "colour": "#rrggbb" }],
  "paths":   [{ "id", "points": [[x,y,z],...], "radius": number }],
  "joints":  [{ "id": <item id>, "kind": "hinge|ball-and-socket|pivot|gliding|saddle|condyloid",
                "bones": [<item id>, <item id>], "pivot": [x,y,z], "axis": [x,y,z], "rangeDeg": [min,max] }],
  "bodies":  [{ "id", "name", "type": "Bone|Muscle|Organ|Vessel|Nerve|Gland|Joint|Skin|Lymphatic|Tract", "systems": [systemId,...],
                "aliases": [str], "summary": str, "facts": [2..3 str], "stats": { "Location": str, "Size": str },
                "sizeCm": number, "pickable": false (optional, skin only),
                "gen": { "shape": str, "pos": [x,y,z], "size": [..], "from": [..], "to": [..], "r": number,
                         "rot": [degX,degY,degZ], "mirror": bool, "path": <path id> } }] }
```
Limits: `summary` at most 160 characters, each fact at most 120 characters. Paired parts (both femurs, both kidneys) are one item with `gen.mirror: true`.

Front end, new directory `solar-system/src/topics/human-body/`:
- `layers.js`: `createLayerManager({ systems, items, build, setVisible })` where `items` are data bodies, `build(item) -> Object3D` builds one item, and `setVisible(item, bool)` shows or hides a built item. Returns `{ ensureBuilt(systemId), setLayer(systemId, on), isolate(systemId), showAll(), reveal(itemId), isOn(systemId), isItemVisible(itemId), visibleIds() }`.
- `shapes.js`: generic shape builders `(ctx, gen) -> Object3D`: `ellipsoid`, `bone`, `spindle`, `tube`. `ctx = { THREE, material(systemId), geometry(key, make), path(id), track(obj) }`.
- `gen/<system>.js`: `export function build(ctx, item) -> Object3D` for items whose home system is `<system>`, one file per system. Each item's returned object carries `userData.id = item.id` on its root.
- `index.js`: `createHumanBodyTopic(env)` returning the topic interface.

Topic interface additions (all optional, solar system ignores them; defaults keep its behaviour): `pick(raycaster) -> id|null`, `reveal(id)`, `labels: 'all'|'selected'`, `reset()`, `setLayer(id, visible)`, `isolate(id)`, and `env.ui = { panel: HTMLElement, showInfo(def), hideInfo() }`.

Python, `voice-server/topics/base.py` `Topic` gains `rules: Callable[[str, "Topic"], Optional[Reply]] = None` and `actions: dict = {}` (action name to `validator(args) -> args|None`).

Test commands: `cd voice-server && .venv\Scripts\python.exe -I tests/<file>.py`; `cd solar-system && npm test`; `cd solar-system && npm run build`.

## Review Focus

1. Asking for a part whose layer is off or not yet built ("where is the liver", clicking a name, `select`) turns its layer on and selects it; it never selects something invisible. (Task 2, Task 4, Task 11)
2. The skin shell and every hidden layer are never picked by a click or an AR tap. (Task 2, Task 4)
3. Leaving the body topic mid-selection, with layers toggled or isolated, then reopening it or opening the solar system: nothing leaks (geometries disposed, panel and info removed), and the reopened body is back to the default layers. (Task 4)
4. A part in several systems (pancreas, diaphragm, thymus) is visible while any of its systems is on, and hiding one of its systems does not hide it while another is on. (Task 2)
5. Voice phrases collide with item names: "skin", "heart", "bone", "nerve", "the skeleton", "show me the solar system" while inside the body, "reset" and "go home". (Task 11)

---

### Task 1: Data schema, validator and the ten systems

**Files:**
- Create: `solar-system/src/data/human-body.json` (title, notes, the 10 systems, empty `paths`, `joints`, `bodies`)
- Create: `solar-system/src/topics/human-body/validate.js`
- Test: `solar-system/test/human-body-data.test.js`

**Interfaces:**
- Produces: `validateHumanBody(data) -> string[]` (list of problems, empty when valid), `FORBIDDEN_WORDS`, and `radiusOf(item) -> number` (`Math.max(0.3, item.sizeCm / 17.5)`). Later tasks add items and the test keeps passing.

- [ ] **Step 1: Write the failing test** `human-body-data.test.js`, reading the JSON with `fs`. Tests: `systems has exactly the ten ids`, `every system has name, summary, 2+ facts and a hex colour`, `validate reports a duplicate id`, `validate reports an unknown system reference`, `validate reports a missing path or joint bone`, `validate reports a forbidden word`, `validate reports an over-long summary or fact`, `validate reports a part id that also exists in solar-system.json`, `radiusOf(sizeCm 175) is 10 and radiusOf(sizeCm 1) is 0.3`, and `the shipped data has no problems`.
- [ ] **Step 2: Run** `cd solar-system && npm test`. Expected: FAIL (module and JSON missing).
- [ ] **Step 3: Implement** `validate.js` per the schema in Shared interfaces (an item's first system must exist; every `gen.path` is a path id; every joint id is an item and its bones are items). Write the 10 systems: summaries and facts are short textbook statements; colours: skeletal `#e8e2d0`, muscular `#c0524a`, nervous `#f2d34a`, circulatory `#d8323c`, respiratory `#6fb7e8`, digestive `#d98f4e`, urinary `#d6b84a`, endocrine `#a06bd1`, lymphatic `#5bc99a`, integumentary `#e0b49a`. System aliases: skeletal `["skeleton","bones","skeletal system"]`, muscular `["muscles","muscle system"]`, and so on for each.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `git add solar-system/src/data/human-body.json solar-system/src/topics/human-body/validate.js solar-system/test/human-body-data.test.js && git commit -m "Add human body data schema, validator and systems"`

### Task 2: Layer manager

**Files:**
- Create: `solar-system/src/topics/human-body/layers.js`
- Test: `solar-system/test/layers.test.js`

**Interfaces:**
- Consumes: the item and system data shape from Shared interfaces.
- Produces: `createLayerManager` as specified above. `setVisible(item, bool)` is called whenever an item's visibility changes; `build(item)` is called at most once per item, only when some system containing the item is first turned on.

- [ ] **Step 1: Write the failing tests** with fake `build`/`setVisible` and a tiny item set (pancreas in `digestive` and `endocrine`, liver in `digestive`, femur in `skeletal`): `nothing is built until a layer is turned on`, `turning a layer on builds only the items in that system, once`, `turning it off and on again does not rebuild`, `a multi-system item stays visible while either system is on` (pancreas: digestive off with endocrine on stays visible), `isolate shows only that system's items and turns every other layer off`, `isolate keeps a shared item visible if it belongs to the isolated system`, `showAll turns every layer on and builds the rest`, `reveal(itemId) turns on the item's home system if none of its systems is on and returns true, and does nothing and returns true if one already is`, `reveal of an unknown id returns false`, `visibleIds lists exactly the visible items` (the test for Review Focus 2 and 4), and `an item with pickable false is never in visibleIds but is still revealed`.
- [ ] **Step 2: Run** `npm test -- --test-name-pattern layers` (or the whole suite). Expected: FAIL.
- [ ] **Step 3: Implement** `layers.js` as a pure module (no Three.js imports). State: a set of on-systems and a built set; an item's visibility is "any of its systems is on". `visibleIds` excludes items with `pickable === false`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `git add solar-system/src/topics/human-body/layers.js solar-system/test/layers.test.js && git commit -m "Add lazy layer manager"`

### Task 3: Shell hooks for topics (solar system unchanged)

**Files:**
- Modify: `solar-system/src/main.js`, `solar-system/src/ar.js`, `solar-system/index.html`, `solar-system/src/style.css`, `solar-system/src/voice.js`
- Test: `solar-system/test/topic-hooks.test.js` (pure helper), plus a browser check with the CDP driver (see below)
- Create: `solar-system/src/topic-hooks.js`

**Interfaces:**
- Produces: `topic-hooks.js` exports `pickBody(topic, bodies, raycaster) -> id|null` (uses `topic.pick(raycaster)` when present, otherwise intersects `bodies.map(b => b.mesh)` non-recursively as today and returns `hit.object.userData.id`), and `showLabel(topic, body, selected) -> bool` (`topic.labels === 'selected'` shows only the selected body's label; default shows all). `topicEnv.ui = { panel, showInfo(def), hideInfo() }`. `index.html` gains `<div id="topic-panel" hidden>` (inside the same overlay root as `#info`). `window.solar` gains `layer(id, visible)` and `isolate(id)`, which call `activeTopic.setLayer/isolate` when present. `select(id)` calls `activeTopic.reveal?.(id)` first. `resetView()` calls `activeTopic.reset?.()`. `fillInfo` is refactored to `fillInfo(def)` so a system definition can be shown. `ar.js` takes `pick(raycaster) -> id|null` instead of `getBodies`. `voice.js` `runAction` handles `layer` and `isolate` (ignored on the landing, and ignored when the active topic has no such function). The `beforexrselect` list in `ar.js` includes `topic-panel`.

- [ ] **Step 1: Write the failing tests** `topic-hooks.test.js` with fake objects: `pickBody falls back to the body meshes when the topic has no pick`, `pickBody uses topic.pick when present and returns its id`, `pickBody returns null when nothing is hit`, `showLabel shows every label by default`, `showLabel in selected mode shows only the selected body`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** the helpers and wire them into the shell as listed under Interfaces. Defaults must leave the solar system byte-for-byte equivalent in behaviour: it defines none of the new hooks.
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS and a built bundle.
- [ ] **Step 5: Regression check in the browser.** Start Vite on port 5199 and drive headless Edge with a throwaway CDP script in the scratchpad (not committed): open the solar system from the landing, click a planet (selection and info panel work), hover shows a pointer, labels show, Home returns, no JavaScript errors. Stop only the processes you started, by port. Record the result in the ledger.
- [ ] **Step 6: Commit** `git add solar-system/src solar-system/index.html solar-system/test && git commit -m "Add optional topic hooks: pick, reveal, labels, reset, panel"`

### Task 4: The body topic scaffold, skin, panel, and shared shapes

**Files:**
- Create: `solar-system/src/topics/human-body/index.js`, `shapes.js`, `materials.js`, `gen/integumentary.js`
- Modify: `solar-system/src/main.js` (add `'human-body'` to `TOPIC_BUILDERS` only; the landing button stays disabled until Task 12), `solar-system/src/style.css` (panel)
- Test: `solar-system/test/human-body-topic.test.js`

**Interfaces:**
- Consumes: `createLayerManager` (Task 2), the topic hooks (Task 3), `validateHumanBody` and `radiusOf` (Task 1).
- Produces: `createHumanBodyTopic({ THREE, world, scene, tex, ui }) -> topic` with `id 'human-body'`, `title`, `notes`, `data`, `bodies` (one entry per item: `{ def, mesh (an anchor Group at gen.pos or the midpoint of from/to), radius }`), `home { pos: (0,11,38), target: (0,10,0) }`, `timeControls: false`, `labels: 'selected'`, `infoRows(def) -> Object.entries(def.stats)`, `focusDistance(b) -> Math.max(4, b.radius * 3.2)`, `update() -> false`, `pick`, `reveal`, `reset` (default layers: `integumentary` drawn as a ghost shell, `skeletal`, `circulatory`; camera and selection handled by the shell), `setLayer`, `isolate`, `ar { scale: 0.05, lift: 0, label: 'the human body', onEnter, onExit }`, `dispose`. `shapes.js` exports `ellipsoid`, `bone`, `spindle`, `tube` as in Shared interfaces. `materials.js` exports `makeMaterials(THREE, systems) -> { material(systemId), ghost }` (one `MeshStandardMaterial` per system colour; the skin ghost is transparent, `depthWrite: false`).
- The panel (built into `env.ui.panel`): one row per system with a checkbox (layer on/off) and a name button (isolate that system and `showInfo` its summary and facts); a "Show all" button; collapsed behind a "Layers" button at 700 px wide or less, and at 520 px high or less. A body without items yet still builds (skin shell only).

- [ ] **Step 1: Write the failing tests** with the real `three` package (it runs without WebGL): `shapes: each builder returns a Mesh with a finite, non-empty bounding box`, `shapes: the same geometry key is reused (one BufferGeometry for two calls)`, `topic: builds with no items, with the skin shell as the only mesh`, `topic: default layers are skin, skeletal and circulatory`, `topic: pick ignores the skin shell and ignores hidden layers` (Review Focus 2), `topic: reveal turns on a hidden part's layer`, `topic: dispose removes everything from world and scene and disposes every tracked geometry and material` (Review Focus 3; count `dispose` events), `topic: dispose twice does not throw`, `topic: reset restores the default layers after isolate`, `topic: ui panel rows match the systems and are removed on dispose`. Use a temporary in-test data object with 3 sample items, not the shipped JSON.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** the files. `pick(raycaster)`: intersect (recursive) the built groups of `visibleIds()` only, walk each hit up to a root with `userData.id`, return that id. All geometry and materials go through `track()`. Layer building goes through the layer manager; `build(item)` calls `gen[item.systems[0]].build(ctx, item)` and mirrors with a negative-x clone when `gen.mirror`.
- [ ] **Step 4: Run** `npm test && npm run build`. Expected: PASS.
- [ ] **Step 5: Browser check** (throwaway CDP script): temporarily call `window.solar.setTopic('human-body')`. Confirm the scene shows the ghost skin, the panel lists ten systems, toggles do not throw, and the panel fits at 1100x700, 390x800 and 844x390 without covering the whole screen (the panel's bounding box is inside the viewport and it collapses at the small sizes). Then reopen the solar system and confirm `#topic-panel` is empty and hidden.
- [ ] **Step 6: Commit** `git add solar-system/src solar-system/test && git commit -m "Add the human body topic scaffold, skin shell, layer panel and shapes"`

### Task 5: Skeletal system (about 40 items including 9 joints)

**Files:**
- Create: `solar-system/src/topics/human-body/gen/skeletal.js`
- Modify: `solar-system/src/data/human-body.json`
- Test: `solar-system/test/gen-skeletal.test.js`

**Interfaces:**
- Consumes: `shapes.js` and the item schema; produces items with `systems[0] === 'skeletal'` and entries in `joints`.
- Items (at least 40): skull, mandible, cervical vertebrae, thoracic vertebrae, lumbar vertebrae, sacrum, coccyx, sternum, ribs (instanced: 12 per side from one geometry), clavicle, scapula, humerus, radius, ulna, carpals, metacarpals, finger bones, pelvis, femur, patella, tibia, fibula, tarsals, metatarsals, toe bones, hyoid; joints (type `Joint`): shoulder, elbow, wrist, hip, knee, ankle, neck, spine, jaw. Joints carry `joints[]` data (bones, pivot, axis, `rangeDeg`) used by Phase C, and are built as a small marker sphere at the pivot.

- [ ] **Step 1: Write the failing test** `gen-skeletal.test.js`, which loads the shipped JSON and builds every skeletal item: `builds every skeletal item to a Group with a mesh`, `every item's bounding box is inside the body box x in -12..12, y in -1..22, z in -6..6`, `ribs and vertebrae are instanced (at most 4 meshes for the ribs item)`, `every joint references two skeletal bones and has an axis of non-zero length`, `femur length is about the right proportion (between 4.5 and 5.8 units, 40 to 50 cm)`, `the skeletal items total at least 40`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** `skeletal.js` (`build(ctx, item)`; special shapes `skull`, `ribs`, `vertebrae`, `pelvis`, `hand`, `foot`, `sternum` using `shapes.js` pieces and `InstancedMesh` for repeats) and author the data: summaries and facts must be short, checkable textbook statements; `stats.Location` and `stats.Size` filled for each.
- [ ] **Step 4: Run** `npm test`. Expected: PASS (including the data validator test).
- [ ] **Step 5: Browser check:** turn the skeletal layer on alone with `isolate('skeletal')` and look at a screenshot; fix gross proportion errors only.
- [ ] **Step 6: Commit** `git add solar-system/src solar-system/test && git commit -m "Add the skeletal system and joints"`

### Task 6: Muscular system (about 30 items)

**Files:** Create `gen/muscular.js`; modify `human-body.json`; test `solar-system/test/gen-muscular.test.js`.

**Interfaces:** Consumes `spindle` and `ellipsoid`; muscles are static shapes (no deformation, spec Non-goals).
- Items (at least 28): deltoid, pectoralis major, biceps, triceps, brachialis, forearm flexors, forearm extensors, trapezius, latissimus dorsi, rhomboids, rectus abdominis, external obliques, erector spinae, gluteus maximus, iliopsoas, quadriceps, hamstrings, adductors, sartorius, gastrocnemius, soleus, tibialis anterior, sternocleidomastoid, masseter, temporalis, intercostals, diaphragm (systems `['muscular','respiratory']`), pelvic floor, and similar. Paired muscles use `mirror`.

- [ ] **Step 1: Write the failing test:** `builds every muscular item`, `every bounding box is inside the body box`, `diaphragm belongs to both muscular and respiratory`, `no two muscle items have an identical position and size` (catches copy-paste), `at least 28 muscular items`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** the generator and data.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Browser check:** isolate muscular, look at a screenshot.
- [ ] **Step 6: Commit** `git add solar-system/src solar-system/test && git commit -m "Add the muscular system"`

### Task 7: Circulatory system (about 26 items)

**Files:** Create `gen/circulatory.js`; modify `human-body.json` (paths too); test `gen-circulatory.test.js`.

**Interfaces:** Consumes `tube(ctx, gen)` (a `TubeGeometry` along a `CatmullRomCurve3` through `paths[gen.path].points`) and `ctx.path(id)`. The waypoint paths are the single source of truth for later flow animation (spec Design notes), so vessel items reference a `path` id and never hard-code a curve.
- Items (at least 24): heart (stylised: two chambers pairs from ellipsoids, systems `['circulatory']`), aorta (arch and descending), superior and inferior vena cava, pulmonary arteries and veins, coronary arteries, carotid arteries, jugular veins, subclavian, brachial, radial and ulnar arteries, femoral artery and vein, iliac arteries and veins, renal arteries and veins (systems also `urinary`), hepatic portal vein (also `digestive`), mesenteric arteries, great saphenous vein, and similar. Arteries use the system colour red, veins a blue tint (item `gen.tint`).

- [ ] **Step 1: Write the failing test:** `every vessel item references an existing path`, `every path has at least 3 points and a positive radius`, `builds every circulatory item`, `the heart is inside the chest region (x -3..3, y 11..15)`, `the aorta path starts at the heart`, `at least 24 circulatory items`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** the generator and author the waypoint paths and data.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Browser check:** isolate circulatory; confirm vessels connect to the heart in a screenshot.
- [ ] **Step 6: Commit** `git add solar-system/src solar-system/test && git commit -m "Add the circulatory system with waypoint paths"`

### Task 8: Nervous system (about 20 items)

**Files:** Create `gen/nervous.js`; modify `human-body.json`; test `gen-nervous.test.js`.

**Interfaces:** Consumes `tube` and `ellipsoid`; nerves reference `paths` like vessels.
- Items (at least 18): cerebrum, cerebellum, brainstem, spinal cord, cranial nerves (grouped), optic nerve and eyes, vagus nerve, phrenic nerve, brachial plexus, median, ulnar and radial nerves, intercostal nerves, lumbar plexus, sciatic nerve, femoral nerve, tibial nerve, common peroneal nerve.

- [ ] **Step 1: Write the failing test:** `builds every nervous item`, `every nerve references an existing path`, `the brain is inside the head (y 16.5..20)`, `the spinal cord runs from the brainstem down to the lower back (path spans at least 7 units of y)`, `at least 18 nervous items`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** the generator and data.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Browser check:** isolate nervous, look at a screenshot.
- [ ] **Step 6: Commit** `git add solar-system/src solar-system/test && git commit -m "Add the nervous system"`

### Task 9: Respiratory and digestive systems (about 10 and 18 items)

**Files:** Create `gen/respiratory.js`, `gen/digestive.js`; modify `human-body.json`; test `gen-organs.test.js`.

**Interfaces:** Consumes `ellipsoid` and `tube`; the pancreas is in `['digestive','endocrine']` (Review Focus 4 data).
- Respiratory (at least 9): nasal cavity, pharynx, larynx, trachea, left and right bronchi, right lung, left lung (separate items, since they have different lobe counts), and the diaphragm already in Task 6. Digestive (at least 16): mouth and teeth, tongue, salivary glands, esophagus, stomach, liver, gallbladder, pancreas, duodenum, jejunum, ileum, caecum, appendix, ascending, transverse and descending colon, sigmoid colon, rectum, anus. The small intestine is a long tube along a coiled path; reuse one geometry.

- [ ] **Step 1: Write the failing test:** `builds every respiratory and digestive item`, `lungs sit either side of the heart without overlapping each other`, `the stomach is on the patient's left (x > 0) and the liver on the right (x < 0)`, `the pancreas is in digestive and endocrine`, `at least 9 respiratory and 16 digestive items`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** both generators and the data.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Browser check:** isolate each, screenshot, and check organs sit inside the skin shell.
- [ ] **Step 6: Commit** `git add solar-system/src solar-system/test && git commit -m "Add the respiratory and digestive systems"`

### Task 10: Urinary, endocrine, lymphatic and integumentary systems

**Files:** Create `gen/urinary.js`, `gen/endocrine.js`, `gen/lymphatic.js`; extend `gen/integumentary.js` (from Task 4); modify `human-body.json`; test `gen-small-systems.test.js`.

**Interfaces:** Consumes `ellipsoid` and `tube`.
- Urinary (at least 6): kidneys (mirror), ureters, bladder, urethra. Endocrine (at least 8): pituitary, pineal, thyroid, parathyroids, thymus (`['lymphatic','endocrine']` home is lymphatic; list it there), adrenal glands, pancreas is already in Task 9. Lymphatic (at least 9): thymus, spleen, tonsils, cervical, axillary and inguinal lymph nodes, thoracic duct, lymphatic vessels, appendix is already digestive. Integumentary (at least 3): skin (`pickable: false`, built as the ghost shell in Task 4), nails, hair.

- [ ] **Step 1: Write the failing test:** `builds every item of these four systems`, `the skin item is not pickable`, `the thymus is visible when only the endocrine layer is on` (through the layer manager and the real data), `item totals so far reach at least 150 and at most 250`, `every item's first system has a generator`.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** the generators and data. Check the item total: if it is under 150, add items (more muscles and bones are the cheapest), not filler.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Mesh budget check:** build every layer in a node test and assert `meshes <= 900`, with the instanced repeats counted once (this is the performance guard from Global Constraints).
- [ ] **Step 6: Commit** `git add solar-system/src solar-system/test && git commit -m "Add urinary, endocrine, lymphatic and integumentary systems"`

### Task 11: Voice rules and actions for the body (Python)

**Files:**
- Create: `voice-server/topics/human_body.py`, `voice-server/tests/test_human_body.py`
- Modify: `voice-server/topics/base.py` (new `rules` and `actions` fields), `voice-server/lesson.py` (generic hooks), `voice-server/server.py` only if a hook needs it

**Interfaces:**
- Consumes: the data file from Task 1 to 10 (read from `solar-system/src/data/human-body.json`, as the solar topic does).
- Produces: `human_body.TOPIC` (not registered until Task 12) with `noun "body part"`, attribute kinds `where` ("where is the liver"), `system` ("what system is the pancreas in", "which systems is the thymus in"), `size`, `function` ("what does the liver do"), a superlative function over `sizeCm` ("longest bone", "largest organ", "biggest muscle", "smallest bone", "largest gland"), `actions = { "layer": ..., "isolate": ... }` with validators that accept `layer {id: <system id>, visible: bool}` and `isolate {id: <system id>}` and reject anything else, and `rules(t, topic)` returning a `Reply` for: "show/isolate/only the <system alias>", "show everything / all the systems" (action `reset`), "hide/remove/turn off the <system alias>" and "turn on/add the <system alias>" (action `layer`). `lesson.validate_action` consults `topic.actions` before the generic whitelist, and `lesson._interpret` calls `topic.rules` after navigation and before the reset rule.

- [ ] **Step 1: Write the failing test** `test_human_body.py` (the same style as `test_navigation.py`, passing the topic object directly): `show the circulatory system -> isolate circulatory`, `show me the skeleton -> isolate skeletal`, `only the muscles -> isolate muscular`, `hide the skin -> layer integumentary false`, `turn on the nervous system -> layer nervous true`, `show everything -> reset`, `where is the liver -> select liver and a Location sentence` (Review Focus 1), `what system is the pancreas in -> mentions digestive and endocrine`, `what does the heart do -> the heart summary`, `which bone is the longest -> femur`, `which is the largest organ -> skin or the largest by sizeCm; the rule's choice is pinned to the data`, `tell me about the femur -> select femur`, `thigh bone -> select femur (alias)`, `show me the solar system -> open-topic, not a body rule` (Review Focus 5), `go home -> reset`, `a plain question -> llm`, `validate layer with an unknown system is rejected`, `validate isolate with a non-string id is rejected`, `validate layer with a non-bool visible is rejected`, `ids are unique across body and solar topics`, `the greeting and help text name systems`. Also assert the solar-system topic's replies are unchanged by running `test_lesson_rules.py` and `test_navigation.py` unchanged.
- [ ] **Step 2: Run** `cd voice-server && .venv\Scripts\python.exe -I tests/test_human_body.py`. Expected: FAIL.
- [ ] **Step 3: Implement** the base fields, the two hooks in `lesson.py`, and `human_body.py` (system alias matching is whole-word, longest first, so "nervous system" beats "system"; "skin" resolves to the item when the utterance is a question and to the layer when it starts with show/hide/turn).
- [ ] **Step 4: Run** all five existing Python test files plus `test_human_body.py`. Expected: all pass.
- [ ] **Step 5: Commit** `git add voice-server && git commit -m "Add human body voice rules and layer/isolate actions"`

### Task 12: Go live: AR, landing button, deep link, docs

**Files:**
- Modify: `voice-server/topics/__init__.py` (register the body topic; remove it from `COMING_SOON`), `solar-system/src/landing.js` (`available: true`), `solar-system/src/topics/registry.js` (`TOPIC_META` entry with aliases `['body','human']`, no body ids), `solar-system/src/ar.js` and `solar-system/src/main.js` as needed for the panel inside the overlay, `voice-server/tests/test_navigation.py` (the coming-soon rows become open-topic rows), `solar-system/test/landing.test.js` and `registry.test.js`, both READMEs, the top-level `README.md`
- Test: updates to the files above

**Interfaces:** Consumes everything above. The body topic's `ar.onEnter` hides nothing and `onExit` restores layers; the AR overlay shows the layer panel (it lives inside the DOM overlay root and is excluded from scene taps by `beforexrselect`). Headset browsers without a DOM overlay use voice for layers.

- [ ] **Step 1: Write the failing tests:** `test_navigation.py`: "open the human body" now returns `open-topic` with the action `topic human-body`, and the old coming-soon rows are replaced (not deleted: the unavailable-topic path is kept covered with a stub id added to `COMING_SOON` inside the test); `landing.test.js`: `canOpen('human-body', builderIds)` is true when the builder exists; `registry.test.js`: `resolveHash('#human-body')` and `#body` resolve to the topic with no body id; `test_topics.py`: `registered_ids()` contains `human-body`.
- [ ] **Step 2: Run** all Python tests and `npm test`. Expected: the new rows FAIL.
- [ ] **Step 3: Implement** the registration and flips, make AR placement work for the body (scale 0.05, a tap on a part selects it through `pick`), and update the three READMEs (landing, new topic, voice phrases, layers panel, how generators are organised, the AR notes: Android Chrome tested only on desktop here, headset best-effort and untested).
- [ ] **Step 4: Run** every Python test file, `npm test`, `npm run build`. Expected: all green.
- [ ] **Step 5: End-to-end browser check** (throwaway CDP script plus a scratch voice server on its own port): landing shows an enabled Human Body button; clicking it opens the body with the panel; toggling layers builds them lazily (record the mesh count before and after); a voice text request "show the nervous system" arrives as an `isolate` action and runs; "where is the liver" selects the liver with its layer turned on and the info panel filled; Home returns to the landing; reopening the body shows default layers; the solar system still opens and works; phone sizes 390x800 and 844x390 have nothing clipped; no JavaScript errors. State plainly what was not driven: a real microphone, AR on a device and headsets.
- [ ] **Step 6: Commit** `git add -A -- <the files above> && git commit -m "Go live: human body on the landing, AR placement, docs"`

---

## Self-review (done)

- **Spec coverage (Phase B):** item/system/joint data and 150 to 250 items (Tasks 1, 5 to 10); one generator per system (5 to 10); lazy layer building (2, 4); layer toggles, isolate and explain a system (4); selection and labels (3, 4); topic switching (existing landing plus Task 12); voice rules and actions for systems (11); AR/MR placement, tap-to-select and layer controls in the overlay (3, 12). Phase C items (animations, `animate` and `joint` actions) are out of scope by design; joints and paths are stored so Phase C needs no data change.
- **Type consistency:** `createLayerManager` methods, `pick`, `reveal`, `setLayer`, `isolate`, `reset`, `labels` and `env.ui` names are the same in every task that uses them.
- **Review Focus** lines each name the task holding their test.
- **Known judgment calls (also to be ledgered by the executor):** paired parts are one mirrored item; `joints` entries share an id with a `Joint` item; body item deep links (`#liver`) are not supported (only `#human-body`, `#body`); labels show only for the selected part; default layers are skin, skeletal and circulatory.
