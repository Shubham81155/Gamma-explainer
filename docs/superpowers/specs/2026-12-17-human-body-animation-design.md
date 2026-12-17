# Human Body animation (Phase C): design

Short design for the last phase of the Human Body topic. The parent spec is `2026-12-17-human-body-topic-design.md`; it fixes the
four animations and their order. This document records what was decided for building them. **Approved by the user** with one
answer: animations run **only when asked** (nothing moves when the body opens).

## Intent
Teach how the body works, not only what it contains: heart beats, lungs breathe, blood flows, nerves carry signals, joints
bend. Schematic, not physiological (parent spec, "No physiological simulation").

## Goals
- Four animations, each shippable alone, in this order: heartbeat and breathing, blood flow, nerve signals, joint movement.
- Start and stop by voice, by a small control strip in the layer panel, and by `window.solar.animate(id, on)`.
- Starting an animation shows what it needs (heartbeat shows the heart's layer), so it never animates something invisible.
- Works in AR with no extra code (the loop already runs there).

## Non-goals and anti-goals
- No new runtime dependency, no models, no audio, no per-particle meshes (particles are instanced).
- No muscle deformation. No simulation of pressure, rate control or electrical physiology.
- Nothing animates by default; an idle body must not redraw (the scene draws on demand, to save battery).
- No regression to the solar system, the landing, or the Phase B voice answers.

## Constraints
- The shell redraws only when `topic.update()` returns true, so a running animation returns true and an idle one returns false.
- Reduced motion (`prefers-reduced-motion`): animations still start when asked, but run at half tempo and without amplitude gain.
- Voice actions stay whitelisted and validated against the body's own animation ids, joints and sides.

## Approaches considered
1. **One animator, one module per animation (chosen).** A small controller owns start/stop/tempo/idle detection; each animation
   is a module with `start/stop/update/dispose`. Each is testable headlessly and shippable alone.
2. Animate inside each system's generator. Rejected: generators run lazily per layer and know nothing about time or voice.
3. Skeletal animation with a skinned mesh. Rejected: the body is built from separate generated parts; skinning would mean
   re-authoring every part.

## Decisions
- **Heartbeat:** the heart's anchor scales about its centre with a "lub-dub" envelope at 72 beats per minute times tempo.
- **Breathing:** both lungs scale about their centres and the diaphragm anchor drops, on a 4 second cycle divided by tempo.
- **Blood flow and nerve signals** share one particle engine that moves instanced spheres along the existing waypoint paths.
  Arteries red away from the heart, veins blue toward it; nerve signals are short bright bursts travelling away from the brain
  and spinal cord (the optic nerves travel toward the brain). Path direction is checked by a test, and a path authored the wrong
  way round gets a `reverse` flag in the data instead of a hand-edited point list.
- **Joint movement:** the data gains, per joint, the bones that rotate with it (`moves`) and its parent joint, so the elbow
  carries the forearm and hand and also follows the shoulder. Left and right are driven separately: the mirrored twin of a part
  is a separate group, so one arm can move alone. While joints animate, the body shows only the skeletal layer (muscles, vessels
  and nerves would stretch); the previous layers return when the animation stops.
- **Voice:** `animate {id, on}` (id is an animation id, or `all` with `on:false`), `joint {id, side}` (one smooth bend and return),
  `tempo {direction}` (faster or slower). "show breathing" is the animation; "show the respiratory system" is still the layer.
- **UI:** a row of four toggle buttons and a tempo button under the layer rows. No per-joint sliders (cut as not cheap enough).
- **Reset and leaving:** Reset view, switching topic and closing all stop every animation and restore every moved part.

## Left to the builder
Exact easing curves, particle counts and colours, the wording of spoken answers, and the bone chains per joint within the
skeleton the data already has.
