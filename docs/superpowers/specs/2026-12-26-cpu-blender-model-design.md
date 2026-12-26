# CPU topic, third pass: a realistic model built in Blender

Asked for: "use blender to build a realistic CPU through optimized code and use full capability of Three.js". Approved with "yes i want whole board".

## Intent
Learners should feel they are looking at a real processor on a real board, not coloured blocks (our reading of the why; not corrected by the user).

## Goals
- Every part in the explore view (package, cooler, VRM, slots, RAM, connectors, chipset, ports, board) is a realistic model.
- One Blender Python script builds it, so rerunning the script rebuilds the file.
- Three.js: physically based materials (brushed metal, thin-film sheen on the die), studio lighting, contact shadows, glow on pulses, close-up focus blur.
- GLB under 3 MB; under 150,000 triangles with every layer on. Runs on Intel UHD graphics and phones.

## Non-goals and anti-goals
- No real brand, logo or specific chip. No WebGPU renderer (AR and phones need WebGL). Build mode keeps its own board model.
- Must not break labels, picking, outlines, Explode, layers, the lid fade, animations, voice, AR or Build mode.

## Approaches
1. **Model from Blender, one named node per part, fitted to the positions in `cpu.json` (picked).** Realistic, and everything keyed on part ids keeps working.
2. More detail in the code-drawn shapes: no download, but no baked detail and limited realism.
3. Downloaded models: quick, but licences, and no match to the labelled parts.

## Decided
- Node name = part id. Geometry stays inside the part's box in `cpu.json`, so labels, camera distances and outlines still fit.
- Repeated pieces share one mesh; the file is compressed.
- If the model cannot load, the generated parts are used, as today.
- Quality scales with the device: costly effects switch off when frames are slow, and in AR.

## Left to the builder
Exact shapes, texture drawing, light placement, effect strengths, thresholds for the quality steps.
