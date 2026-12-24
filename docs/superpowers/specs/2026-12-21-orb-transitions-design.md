# Orb-guided topic transitions and a smarter Gamma — design

Status: draft, awaiting approval.

## Intent
Changing topic (solar system to CPU, or any topic added later) is a hard cut today: the old scene is disposed and the new one built in
one frame (`setTopic` in `solar-system/src/main.js`). The orb does not react. The goal is for Gamma to feel like a guide who takes you
somewhere: a visible transition with the orb at its centre, spoken guidance around it, and understanding of looser requests.
"More intelligent" is read as smarter routing and awareness, not a bigger model.

## Goals
- A transition effect on every topic change, including to and from the landing. New topics get it for free.
- The orb has a "travelling" look while a switch is in progress.
- Gamma says a short line during the switch ("Let's look inside a computer") and can suggest what to see next.
- Loose phrasing ("how does a computer think?", "something about the inside of a computer") reaches the right topic or action.
- Gamma uses memory of what was covered: "what next?" and "show me the same idea in the CPU" work.

## Non-goals
- No 3D morphing between scenes, no new topics, no change to AR (transitions are skipped while presenting in XR, as `setTopic` already is).
- No larger LLM and no cloud calls. Everything stays local.

## Anti-goals
- A transition must never block input or leave the app stuck: every state has a timeout and falls back to a plain cut.
- The model must never invent an action: only the existing whitelist is sent.
- Rules stay first, so common commands keep their ~0.1-0.5 s response.

## Constraints
- Orb states change only through `setState()` against the `ALLOWED` table in `orb.js`; a new state needs entries in `ALLOWED`, `LOOK`, `TIMEOUT_MS` and `RECOVER_TO`.
- Server actions are validated per topic (`lesson.validate_action`). The topic action already carries `{"id": ...}`.
- Reduced-motion users get a short crossfade instead of the effect.

## Approaches considered
1. **Canvas-only crossfade (CSS).** Smallest change: fade the canvas out, switch, fade in. Does not involve the orb or Gamma's voice, so it misses the point. Rejected.
2. **Shared transition controller in the shell (chosen).** One function wraps `setTopic`/`goHome`: orb enters `TRAVELLING`, the scene dissolves out, the topic is swapped at the midpoint, the scene dissolves in with the existing camera fly-in. The server supplies the spoken line and a suggestion. Works for every topic and is testable as a small state sequence.
3. **Per-topic bespoke transitions.** Each topic owns its in/out effect. Prettiest in theory, but every new topic re-implements it and the effect can drift. Rejected; a topic may later supply an optional accent colour or label to the shared one.

Chosen: approach 2. This is my call, as the how was left to me.

## Design
**Transition (front end).** `transitionTo(id)` in `main.js`: (1) orb to `TRAVELLING` (new state: its own colour, fast spin, pulse; reachable from IDLE, LISTENING, PROCESSING, SPEAKING); (2) scene fades and the orb brightens over about 400 ms; (3) at the midpoint the existing `setTopic` swap runs; (4) the new scene fades in over about 500 ms with the existing fly-in; (5) orb returns to its previous state. Total under 1.2 s. A second request mid-transition replaces the target instead of queueing. In XR, or with reduced motion, it falls back to the current instant switch or a plain crossfade.

**Spoken guidance.** The `topic` action reply from the server includes a one-line `say` taken from the target topic's data (a `intro` field per topic, with a generic fallback). The line plays during the transition. Button presses use the same line, text only.

**Understanding (server).** When no rule matches, the existing LLM fallback gets a short intent prompt (`lesson.intent_system_prompt`) extended with the registered topic names and their one-line descriptions, and may answer with a `topic` action. The result is validated against the registry before it is sent. Rules remain first.

**Context and suggestions (server).** Memory already stores what was covered. Add: "what next?" / "what should I see?" proposes an uncovered topic or part; "the same idea in the CPU" maps a short list of cross-topic pairs (for example orbit speed to clock speed) defined in topic data, falling back to a plain open of the topic.

## Testing
- Unit tests for the orb state table (new state reachable and recoverable, timeouts), and for the transition controller sequence (swap happens once, mid-transition retarget, XR fallback).
- Server tests (existing style under `voice-server/tests`) for intent routing of loose phrases and for rejecting unknown ids.
- Manual check in the browser: solar system to CPU to home by voice and by button, with and without the voice server.

## Left to the builder
Exact colour and easing of the effect, the wording of each topic's `intro` line, and the initial list of cross-topic pairs.
