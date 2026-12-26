# Blender-built CPU model: implementation plan

> **For agentic workers:** execute with superpowers:executing-plans, task by task.

**Goal:** Every part in the CPU explore view is a realistic model from one Blender script, lit and post-processed in Three.js.
**Architecture:** `build_cpu.py` reads `cpu.json` and writes `cpu.glb`, one node per part id in board space. The CPU topic loader fetches it before the topic opens; `model.js` hands each part to the existing anchors, with the generated shapes as fallback. `effects.js` owns post-processing and the quality steps.
**Tech stack:** Blender 5.3 (bpy, numpy), three 0.187, WebGL.
**Spec:** `docs/superpowers/specs/2026-12-26-cpu-blender-model-design.md`

## Global constraints
- GLB under 3 MB, under 150,000 triangles. No brands. WebGL renderer. Build mode keeps `motherboard.glb`.
- Labels, picking, outlines, Explode, layers, lid fade, animations, voice, AR and Build mode keep working.

## Review focus
1. Model fails to load: the generated parts appear. 2. The topic is closed and reopened: the model still draws.
3. A glowing part must not light other parts that share its material. 4. Slow device: effects step down and stay down.
5. AR and the Solar System never go through the effects.

## Tasks
### 1. The model (`scripts/blender/build_cpu.py`, `public/models/cpu.glb`, `test/cpu-model-file.test.js`)
- [ ] Test reads the GLB's JSON: a node for every body id and `decor-core-1..3`; each node's bounds within 0.7 of `partBounds`; size and triangle limits; no brand words.
- [ ] Script: `blender -b -P scripts/blender/build_cpu.py -- [--preview out.png]`; `npm run model`.
### 2. Using it (`src/topics/cpu/model.js`, `index.js`, `main.js`, `test/cpu-model.test.js`)
- [ ] `createModelParts(THREE, scene, { glowing }) -> { has(id), build(id), decor(coreId), materialOf(id), dispose() }`; every mesh has `userData.partId`; ids in `glowing` get their own materials.
- [ ] `createCpuTopic(env, ...)` takes `env.model` (or null). Loader: `loadGltf('/models/cpu.glb')`, null on failure.
### 3. Light and materials (`environment.js`, `model.js`)
- [ ] Studio environment, tone mapping restored on dispose, anisotropic lid, iridescent die, clear-coated board.
### 4. Effects (`src/effects.js`, `main.js`, `test/effects.test.js`)
- [ ] `createQuality({ start, slowMs, frames }) -> { level(), sample(ms) }` steps down only. `createEffects(...) -> { render(focusDistance), setSize(), dispose() }`: 2 = ambient occlusion, focus blur, glow; 1 = glow; 0 = plain. `?quality=0|1|2` fixes it.
### 5. Check in the browser: smoke test, screenshots of explore, close-up, Explode, Build mode; frame times on the real GPU. README and CREDITS.
