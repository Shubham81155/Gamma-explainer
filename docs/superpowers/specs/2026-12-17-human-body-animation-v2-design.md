# Human Body animation, round 2: design

Approved by the user in conversation ("both, go with your design"). Follows `2026-12-17-human-body-animation-design.md`.

## Intent
The user finds the Human Body animation "very poor", both too subtle to see and stiff and blocky in look and movement.
Watching the running app confirmed it: the body fills about two-thirds of the screen at the opening camera distance, blood
particles are not visible at that distance, the heart swells about 10% and the lungs 8%, the joint demo bends only half of each range,
and the animations run alone with no link between them. The body is built from capsules and spheres, so it reads as a mannequin.

## Goals
1. **Auto-framing.** Starting an animation moves the camera in on the relevant part (heartbeat: chest; blood flow: torso and arms;
   nerve signals: the whole nervous system; breathing: chest; a joint bend: that limb). Stopping returns the view the user had.
2. **Bigger, clearer motion.** Heart: a strong lub-dub contraction. Blood: larger, glowing cells with short trails, pulsing outward on each beat.
   Nerves: a bright flash travelling along the nerve. Breathing: the ribcage and the skin shell visibly lift.
3. **Linked animations.** A single "Living body" mode runs heartbeat, breathing and blood flow together, the pulse tied to the heart beat.
4. **Smoother joints.** Ease-in and ease-out on every bend; a walking cycle and an arm wave replace the one-joint-at-a-time demo.
5. **Rounder shapes.** Smooth the main bones and organs and add detail where it shows most.

## Non-goals
- No third-party models, textures or credits (a standing decision). Everything stays generated in code.
- Animations still run only when asked; idle still means no redraws.
- No change to the voice protocol beyond adding commands for the new modes ("living body", "walk", "wave").

## Anti-goals (failure even if it works)
- A change that makes the scene slow on a phone (frame cost must stay near the Phase C baseline) or makes idle redraw.
- Motion that exaggerates until it is anatomically misleading. The app is a teaching tool: stronger, not cartoonish.
- Camera moves that fight the user: if the user orbits, zooms or taps during a framed animation, the app stops steering.

## Approaches considered
- **A. Tune the existing animations** (bigger numbers, bigger particles). Cheap, but does not fix the framing, the linking or the mannequin look.
- **B. Rebuild the animation layer and re-skin the body** (chosen, per the user). Same architecture (animator and modules), new behaviour, and better geometry.
- **C. Import skinned third-party models.** Rejected: credit/licence and the standing "generated in code" decision.

## Constraints
- Same architecture: a module is `{id, start, stop, update(dt, t, tempo), done?, idle?, dispose?}`; the shell redraws only when `update` returns true.
- Same data file format and validator rules; any data change keeps the exact `indent=1` + CRLF recipe.
- Left and right mean the body's own sides. All existing tests stay green.
- Phone-viewport and "not tested on a device" caveats are stated plainly.

## Left to the builder
Exact camera targets and distances, easing curves, how "Living body" shows in the panel strip, the walk cycle's joint angles, and which parts get
more geometry detail (guided by the per-part triangle budget measured in Phase B: about 218k triangles with every layer on).
