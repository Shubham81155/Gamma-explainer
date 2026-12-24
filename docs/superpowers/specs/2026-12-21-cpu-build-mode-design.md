# CPU build mode: assemble the computer from an empty motherboard — design

Status: draft, awaiting approval.

## Intent
Learners see the finished CPU board but never how it comes together. Add a **Build** mode inside the existing CPU topic: the board starts
empty, the learner places each component in order, and Gamma teaches each step. It should feel realistic (the same meshes, textures and
shadows as the explore view) and interactive (you place the parts, mistakes are explained, the finished machine powers on).

## Goals
- An empty motherboard (bare board, socket, slots, headers) with a parts tray; each step highlights where its part goes.
- Steps, in order: CPU into the socket, thermal paste, cooler (heatsink and fan), RAM in the two correct slots (dual channel), 24-pin power,
  8-pin CPU power, then Power on (runs the existing "run an instruction" animation).
- Each step shows a short lesson (what the part does, how it is really fitted, why the order matters).
- A wrong placement or a wrong order is refused with a teaching message, never silently ignored.
- Works by mouse/touch and by voice ("start building", "place the CPU", "what goes next", "undo", "exit build").
- Free explore stays unchanged; Build is entered and left from a button or by voice.

## Non-goals
- No free-form wiring, physics or arbitrary drag placement: on a real board each part has one place.
- No M.2 drive, graphics card, storage or case: the CPU topic has no models for them yet (a later addition).
- No electrical simulation. "Power on" reuses the existing instruction animation.

## Anti-goals
- Build mode must not alter the explore view or its 74 parts, labels, layers or tests.
- A learner can never get stuck: Undo, Reset build, and Exit always work, and a hint names the next step.

## Approaches
1. **Overlay on the existing scene (chosen).** Build hides the parts that are not placed yet and shows the rest; ghost outlines mark targets.
   Reuses meshes, labels, textures and animations; least new code; placed parts match the explore view exactly.
2. A separate simplified build scene. Free to tune, but duplicates the models and the two views drift apart. Rejected.
3. Free drag and drop with physics. Most tactile but far more work, and wrong for a board where a part only fits one place. Rejected.

## Design
**Data.** `src/data/cpu-build.json`: an ordered list of steps `{ id, title, parts: [body ids shown when placed], target: body id for the ghost,
requires: [step ids], lesson, wrong: { <slotId>: message } }`. Existing body ids are reused (socket, substrate, die, pins, thermal-paste,
heatsink, fan, ram, ram-2, ram-slot-2, ram-slot-4, atx-24pin, cpu-power-8pin ...).

**Logic (pure, tested).** `src/topics/cpu/build.js`: state `{ placed[], mode }`, functions `start()`, `place(stepId, slotId)` returning
`{ ok, message, next }`, `undo()`, `reset()`, `hint()`, `complete()`. It checks `requires` (order) and the target slot (for example RAM in
slot 1 or 3 is refused: "use slots 2 and 4 for dual channel"). No Three.js, so it runs under node tests.

**Scene.** The topic enters build mode by showing only the bare-board parts and hiding the rest through the existing layer manager, then
revealing each placed step's parts with a short drop-in (reusing the animator's tween). The ghost target uses the existing outline
(`highlight.js`) in a distinct colour. The lid, explode and layers controls are disabled while building.

**Interaction.** A Build panel (via `shared/panel.js`) shows the tray, the current step's lesson, Undo, Reset and Exit. Click a tray part,
then click its glowing target (or click the target directly). Keyboard-accessible buttons for each tray part. Phones: the same flow with taps.

**Gamma and the orb.** The server adds a `build` action (`{ op: "start"|"place"|"next"|"undo"|"reset"|"exit" }`, validated against the CPU
topic) and CPU rules for the phrases above; Gamma speaks each step's lesson as it comes up, and the orb uses its normal speaking state.
Completing the build speaks a short summary and offers "power on".

## Testing
- Node tests for `build.js` (order, requires, wrong slot, undo, reset, complete) and for `cpu-build.json` (every body id exists, no cycles).
- Voice-server tests for the phrases and for rejecting unknown ops.
- Manual run in the browser: full build by mouse, by voice, a wrong placement, undo, exit back to explore.

## Left to the builder
Drop-in motion and timing, ghost colour, exact lesson wording, and tray layout on small screens.
