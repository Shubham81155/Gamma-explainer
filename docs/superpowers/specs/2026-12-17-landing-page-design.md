# Landing page: design

Date: 2026-12-17. Status: approved by the user in conversation (design, including the button fallback).
Builds on branch `human-body-phase-a` (topic-agnostic refactor, Phase A of `2026-12-17-human-body-topic-design.md`).

## Intent and why
One front door to the whole teaching experience. The app opens on a dark landing screen with only Gamma, the orb, large in the
centre. The person asks for the solar system or the human body (by voice, or with quiet buttons) and the app transitions into
that topic. I read the purpose as a single, calm entry point for teaching; the user did not correct that.

## Goals
- Landing state: no topic active, a large centred orb, a one-line prompt, the Talk button, and two quiet buttons under the orb
  ("Solar System", "Human Body").
- Opening a topic: the landing fades out, the orb shrinks and moves to its normal corner place, and the camera flies in to the
  topic's home view.
- Voice: saying "solar system" / "open the human body" / "take me to the solar system" opens that topic, from the landing or from
  inside another topic. Saying "main menu" / "start screen" / "back to the start" returns to the landing.
- A small Home button in the controls bar returns to the landing.
- The buttons work without voice (mic blocked, voice server off, phone with no mic permission).
- `#solar-system` (and `#solar`, `#<planet>`) deep links skip the landing. No hash means landing.

## Non-goals
- The Human Body topic itself (Phase B). Until it exists, its button is disabled ("coming soon") and asking for it gets a spoken
  "the human body isn't ready yet", with no navigation.
- Remembering the last topic between visits.
- AR from the landing (the Enter AR button only exists inside a topic).

## Anti-goals
- Ever opening an empty or broken scene for a topic that is not built.
- A landing that needs the voice server to be usable.

## Constraints
- Browsers only allow microphone and audio after a tap, so waking Gamma needs one tap on the Talk button (no always-listening).
- Actions stay whitelisted: a new `topic` action is validated (a built topic id, or `home`). Unknown ids are dropped.
- "go home" keeps its current meaning (reset the camera inside a topic). Returning to the landing uses "main menu",
  "start screen", "back to the start" and the Home button. (My call: avoids breaking existing behaviour.)
- Solar-system behaviour inside the topic does not change. Phase A tests keep passing.

## Approaches considered
1. **Landing as a "no topic" state of the existing shell (chosen).** The Phase A topic switching already disposes and builds
   topics; add a home state, a landing overlay and CSS transitions. Smallest change, one app, one orb.
2. **Separate landing page that links to the app.** Simple, but the orb and voice session would restart on every navigation, so
   the spoken transition and "go back" would not work.
3. **Landing as its own Three.js scene.** Prettier, but a second scene to build and keep in step for little teaching value.

## Design notes
- Landing is an HTML overlay (`#landing`) over the dark canvas; the canvas is not rendered while no topic is active.
- One orb element serves both states; its size and position change with a `landing` class on `<body>` (CSS transitions).
- The server learns two things: topics that exist (`topics.get`) and topics that are planned (a `COMING_SOON` list). Navigation
  rules apply in every topic and on the landing.
- The client sends `topic: "home"` while on the landing; the server treats unknown ids as the default topic, so this is safe.

## Decided by the user
- The landing concept (Gamma centred, ask for either topic, transition into it) and the quiet-button fallback.

## Calls I made
- Return-to-landing phrases and the Home button (see Constraints); asking for the current topic again just resets its view.
- Human Body button disabled until Phase B; the body is built later, this adds only the door.
- Orb drawn once at a larger canvas and sized by CSS, so it stays sharp when centred.

## Left to the builder
- Exact copy, animation timing (about 0.8 s for the orb, 1.5 s for the camera), and layout on small phones.
