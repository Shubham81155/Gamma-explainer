# Human Body topic: design (revision 3)

Date: 2026-12-17. Status: **awaiting user approval of revision 3.** Revision 1 (10 organs, no systems) and revision 2
(downloaded Z-Anatomy models) are superseded. The user asked for the whole body, Three.js and 3D animation, and chose
anatomy **generated in code** so that no third-party models, licences or credits are involved. Revision 3 was approved with
one change: include AR/MR (folded into this revision).

## Intent and why
The app is an interactive 3D explainer with a voice guide (Gamma). Today it only knows the solar system. The user wants a
human body version that works the same way (explore in 3D, click, ask Gamma by voice) and covers the whole body: every
major system (nervous, circulatory, skeletal with joints, and so on), animated. I read the purpose as teaching, and the user
did not correct that.

## Goals
- Topic-agnostic app: a topic = data JSON + front-end scene module + Python rules module. The solar system becomes the first
  topic with unchanged behaviour. Switch topics inside one app.
- Human Body topic with these systems as toggleable layers: skeletal (bones and joints), muscular, nervous, circulatory
  (heart, arteries, veins), respiratory, digestive, urinary, endocrine, lymphatic/immune, integumentary (skin).
- About 150 to 250 selectable items (grouped bones, major muscles, major vessels and nerves, organs, joints), each with a
  summary and short facts. Selecting a system isolates its layer and explains it. Items can belong to more than one system.
- All anatomy generated in Three.js code (schematic, textbook-diagram style): simplified bone shapes, tube geometry along
  curves for vessels and nerves, stylised organs, extruded or lofted muscle shapes. No model files.
- Animations in Three.js: heartbeat and breathing; blood circulation flow; nerve signals; joint and skeleton movement.
- AR/MR for the body topic, using the same WebXR `immersive-ar` session the solar system already has: find a surface, tap to
  place the body (about 1 m tall by default, adjustable), walk around it, tap parts to select them, toggle layers and play
  animations from the overlay. Solar-system AR is unchanged.
- Gamma answers by voice about systems, items and joints: "show the circulatory system", "where is the liver",
  "what system is the pancreas in", "bend the elbow".

## Non-goals
- No realistic or medically accurate geometry. The scene says it is schematic.
- No downloaded or third-party models, textures or licences in the first version. (Real models could replace generated
  parts later, because data and scene are separate; that would be a new decision with its own licence check.)
- No native headset app and no hand-tracking or controller-specific UI in the first version. AR/MR is the existing WebXR
  `immersive-ar` session only (see Goals).
- No physiological simulation. Flow and signals are schematic.
- No body-specific knowledge-base retrieval (Wikipedia-style) in the first version. Gamma answers from the item data.
- No medical advice or diagnosis content.
- No muscle deformation. Muscles are static shapes.

## Anti-goals
- A regression in the solar system (same data, same voice answers, same AR).
- A first load that is slow or heavy on phones (generate layers lazily, reuse geometry, instance repeated parts).
- A single giant scene file that nobody can edit: each system gets its own generator module.

## Constraints
- Stack stays Three.js + Vite and the Python voice server, fully local at runtime. No new runtime dependencies.
- Voice actions stay whitelisted and validated against the active topic. New body-only actions (`layer`, `isolate`,
  `animate`, `joint`) are validated against the body topic's systems, animations and joints.
- Performance (my call): the full body should render at a steady frame rate on a mid-range phone with all layers on; use
  merged or instanced geometry for repeated parts (ribs, vertebrae, vessel branches) and generate a system's meshes only when
  its layer is first shown.
- AR/MR runs where the solar system's AR runs today: Android Chrome with ARCore over https. Headsets with passthrough
  (for example Meta Quest's browser) use the same WebXR session and should work, but there is no headset here to test on,
  so headset support is best-effort and untested. Headset browsers may not show the page overlay (`dom-overlay`), so layer
  and animation controls there come from voice commands (and a minimal in-scene control if cheap).
- The topic interface carries per-topic AR settings (`ar: { scale, lift, onEnter, onExit }`), so the shared AR code does
  not hard-code the solar system's `SCALE` and planet boost.
- Windows Smart App Control notes in `voice-server/README.md` still apply.

## Approaches considered
1. **Generalize first, then add the body in phases (chosen).** Shared topic interface, then the body's static scene and
   voice, then animations one at a time. More upfront structure, but each phase is testable and shippable.
2. **Separate body app.** Fastest demo, but duplicates the orb, voice client and server, and every fix is made twice.
3. **Body as if/else inside the existing code.** Least refactoring, but topic checks spread through `main.js`, `lesson.py`
   and `server.py` and get worse with each topic.

For where the anatomy comes from, the user chose **generated in code** over Z-Anatomy (realistic, but CC BY-SA credit and
share-alike) and over a mix of CC0 models (mismatched parts, gaps in vessels, nerves and joints, per-file licence checks).

## Phases (each gets its own plan; they run in this order)
- **A. Topic-agnostic refactor.** Python: characterization test, topic registry, topic-aware `lesson.py` and `server.py`.
  Front end: topic interface, solar system moved behind it, `resolveHash`. (Tasks 1, 2, 4, 5 of the existing plan, unchanged.)
- **B. Body topic: static.** Item, system and joint data JSON; one generator module per system; lazy layer building; layer
  toggles; isolate and explain a system; selection and labels; topic switcher; voice rules and actions for systems;
  AR/MR placement and tap-to-select for the body, with layer controls in the AR overlay.
- **C. Animations**, in this order, each shippable alone: (1) heartbeat and breathing, (2) blood circulation flow,
  (3) nerve signals, (4) joint and skeleton movement.

## Design notes
- **Data:** `human-body.json` has `systems` (id, name, summary, facts, colour), `bodies` (items: id, name, type, systems[],
  summary, facts, stats such as Location and Size, plus the generator parameters or path id it needs) and `joints` (id, name,
  type such as hinge or ball-and-socket, bones[2], pivot, axis, range in degrees). Vessel and nerve centre-lines are
  hand-defined waypoint lists per path; they drive both the tube geometry and the flow and signal animations, so shape and
  animation always agree.
- **Animations:** heartbeat and breathing scale or pulse the heart and lungs at an adjustable rate; blood and nerve signals are
  particles moving along the waypoint curves; joint movement rotates bone groups about joint pivots within their range, and
  the muscular layer is hidden while it plays because muscles do not deform.
- **Selection:** the translucent skin shell is never raycast. Only item meshes in visible layers are selectable.
- **Topic per request:** the browser sends the active topic with each voice message. Missing or unknown means `solar-system`.

## Decided by the user
- Whole-body scope with all systems; Three.js; all four animations (heartbeat/breathing, blood flow, nerve signals, joint and
  skeleton movement); anatomy generated in code with no credit or third-party models; the phased, topic-agnostic approach.

## Calls I made (the user can change these)
- Phases B and C above, the animation order, and the 150 to 250 item range.
- Body AR defaults to about 1 m tall, is a Phase B deliverable, and animations work in AR for free because they live in the
  scene. Headset MR is best-effort and untested (no hardware available).
- No knowledge-base retrieval for the body in the first version.
- Muscles are hidden during joint animation instead of deforming.
- Hand-defined waypoint paths for vessels and nerves, with a debug overlay. This is the most manual piece.
- The design doc is not committed. The user has not asked for a commit.

## Left to the builder
- Exact file layout, the topic interface shape, and the list of items per system.
- Generator techniques per system and how repeated parts are instanced.
- Facts for each item (short, checkable, textbook-level).
- Tests: keep solar-system tests passing; add body-topic data and rules tests as in the phases.
