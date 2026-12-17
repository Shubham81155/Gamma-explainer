# Landing Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The app opens on a landing screen with only Gamma, the orb, large in the centre. Asking for the solar system or the human body (by voice, or with quiet buttons) transitions into that topic, and "main menu" or a Home button returns.

**Architecture:** The landing is a "no topic active" state of the existing shell (Phase A's `setTopic`), shown as an HTML overlay with CSS transitions. The voice server gains topic-navigation rules that work in every topic and on the landing, plus a whitelisted `topic` action. The Human Body topic does not exist yet, so its button is disabled and asking for it only gets a spoken "not ready" reply.

**Tech Stack:** Three.js + Vite front end, Python websocket voice server. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-17-landing-page-design.md`. Builds on branch `human-body-phase-a`.

## Global Constraints
- Solar-system behaviour inside the topic does not change; the Phase A tests (`test_lesson_rules`, `test_topics`, `test_topic_routing`, `test_memory`, `npm test`) keep passing after every task.
- "go home" keeps meaning "reset the camera" inside a topic. Returning to the landing uses "main menu", "start screen", "back to the start", "landing page", "home screen" and the Home button.
- Actions stay whitelisted. The `topic` action is valid only for `home` or the id of a registered (built) topic. `human-body` is not registered, so it is never a valid action.
- The microphone needs a tap, so the landing never listens on its own. The two buttons must work with no voice server and no mic.
- Everything stays local; no new network calls or dependencies.
- Commit by explicit path, on branch `human-body-phase-a` (or a branch cut from it); never on `main`. Co-author line per the session's commit rules.
- Run Python tests with `.venv\Scripts\python.exe -I tests/<file>.py` from `D:\p1\voice-server`; front-end tests with `npm test` from `D:\p1\solar-system`.

## Review Focus
1. Asking for the Human Body (voice, or clicking its disabled button) must never navigate or open an empty scene; the reply says it is not ready.
2. While on the landing there is no active topic: the render loop, selection, pause/speed, AR hooks, labels and a stray `select`/`speed` voice action must not throw.
3. Leaving a topic mid-tour, with something selected, paused, or the info panel open, then reopening the same topic: state is clean and the topic rebuilds (textures reload).
4. Voice server offline or mic blocked: the landing is still usable through the buttons, and the status line explains why voice is unavailable.
5. Asking for the topic you are already in resets its view without a rebuild or flicker; a small phone screen shows the centred orb, prompt and buttons without overlap.

---

### Task 1: Topic-navigation rules and the `topic` action (voice server)

**Files:**
- Modify: `voice-server/topics/__init__.py`, `voice-server/lesson.py`, `voice-server/server.py`
- Create: `voice-server/tests/test_navigation.py`

**Interfaces:**
- Produces in `topics/__init__.py`:
  ```python
  COMING_SOON = {"human-body": "Human Body"}                       # planned topics with no scene yet
  NAV = {"solar-system": ("solar system", "planets"), "human-body": ("human body", "anatomy")}   # spoken names
  def registered_ids() -> list[str]                                 # ids of built topics
  def display_name(topic_id: str) -> str | None                     # "Solar System", "Human Body"; from Topic.title for built topics
  ```
- Produces in `lesson.py`: `interpret(text, selected=None, topic=None, home=False) -> Reply` (new keyword `home`: true while the client is on the landing); `validate_action` accepts `"topic"` (args `{"id": "home" | <registered id>}`); `HOME_PHRASES = ("main menu", "start screen", "back to the start", "landing page", "home screen")`.
- New `Reply.matched` values: `open-topic` (action `topic`), `go-home` (action `topic` with id `home`), `coming-soon` (no action, speaks "The Human Body isn't ready yet. I can open the Solar System." built from `COMING_SOON` and `registered_ids()`).
- Navigation phrases: a nav verb (`open`, `take me to`, `go to`, `show me`, `switch to`, `start`, `explore`, `visit`, `launch`, `let's see`) plus a name from `NAV`, or the bare name (optionally with "the"). Not "tell me about …". Nav is checked before the reset rule, except that inside a topic (home false) text containing "whole" still means reset.
- On the landing (`home=True`): the greeting is "Hi, I'm Gamma. Would you like the Solar System or the Human Body?"; the help reply names both topics; nav applies to every phrasing above including "whole solar system"; unmatched text falls through to the existing rules.
- `server.py`: `Session.handle(self, source, selected, topic, home)`; `on_message` passes `home = (d.get("topic") == "home")`; the protocol docstring documents `"topic":"home"`.

- [ ] **Step 1: Write `tests/test_navigation.py`** (asserts, exit non-zero on failure, imports `_stub_topic`): "open the solar system", "take me to the solar system", "solar system" and "the solar system" → `open-topic` with action `topic`/`solar-system`; "go to the human body" and "show me anatomy" → `coming-soon`, no actions, `say` contains "isn't ready"; "main menu", "back to the start", "home screen" → `go-home` with action `topic`/`home`; "go home" with selected `mars` → still `reset`; "tell me about the solar system" → not `open-topic`; "open the solar system" under the stub topic → `open-topic` (navigation is global); with `home=True`: "show me the whole solar system" → `open-topic`, "hello" says both topic names, "what can you do" mentions both; with `home=False` "show me the whole solar system" → `reset`; `validate_action("topic", {"id": "home"})` valid, `{"id": "solar-system"}` valid, `{"id": "human-body"}` → `None`, `{"id": "zzz"}` → `None`, `{"id": ["x"]}` → `None`.
- [ ] **Step 2: Run it.** `.venv\Scripts\python.exe -I tests/test_navigation.py` → Expected: FAIL (missing `COMING_SOON` / `home` argument).
- [ ] **Step 3: Implement** the registry additions, the `topic` action validation, the nav/home rules in `lesson.interpret`, and the `home` plumbing in `server.py`. Make `validate_action` reject unhashable ids without raising.
- [ ] **Step 4: Run the whole Python set** (`test_navigation`, `test_lesson_rules`, `test_topics`, `test_topic_routing`, `test_memory`) and `py_compile server.py`. Expected: all pass.
- [ ] **Step 5: Protocol check** on a scratch server (`GAMMA_PORT=8799 GAMMA_MEMORY=<scratchpad>\m.db`, client script in the scratchpad dir, not the repo): `{"type":"text","text":"open the solar system","topic":"home"}` → an `action` event `topic`/`solar-system`; "go to the human body" → no action event and a spoken "isn't ready"; "main menu" with `topic:"solar-system"` → `topic`/`home`. Stop only the server you started (by its port).
- [ ] **Step 6: Commit** — "Add topic navigation rules and the topic action".

---

### Task 2: Pure landing helpers (front end)

**Files:**
- Create: `solar-system/src/landing.js`, `solar-system/test/landing.test.js`

**Interfaces:**
- Produces:
  ```js
  export const LANDING_TOPICS = [
    { id: 'solar-system', label: 'Solar System', available: true },
    { id: 'human-body',   label: 'Human Body',   available: false },   // coming soon until Phase B
  ];
  export function canOpen(id: string, builderIds: string[]): boolean    // listed, available, and has a builder
  // Camera position for the fly-in: k=0 is `far` times as far from `target` as `home` is, k=1 is exactly `home`.
  export function introPosition(home: {x,y,z}, target: {x,y,z}, k: number, far = 2.5): {x,y,z}
  ```
  `introPosition` clamps `k` to [0, 1] and eases (cubic ease-out); inputs are plain objects (no Three.js import).

- [ ] **Step 1: Write `test/landing.test.js`:** `canOpen('solar-system', ['solar-system']) === true`; `canOpen('human-body', ['solar-system']) === false` (not available) and `canOpen('human-body', ['solar-system','human-body']) === false` (listed but `available:false`); `canOpen('zzz', [...]) === false`; `introPosition(h, t, 1)` equals `h`; `introPosition(h, t, 0)` is `far`× the distance from `t`; `introPosition(h, t, 2)` equals `h` and `introPosition(h, t, -1)` equals the k=0 position; a mid value is strictly between.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL (module missing).
- [ ] **Step 3: Implement `landing.js`.**
- [ ] **Step 4: Run `npm test`.** Expected: all tests pass.
- [ ] **Step 5: Commit** — "Add landing helpers".

---

### Task 3: Landing state, transitions and controls (shell)

**Files:**
- Modify: `solar-system/src/main.js`, `solar-system/src/voice.js`, `solar-system/index.html`, `solar-system/src/style.css`

**Interfaces:**
- Consumes: `LANDING_TOPICS`, `canOpen`, `introPosition` (Task 2); the server's `topic` action and `topic:"home"` convention (Task 1).
- Produces: `window.solar.setTopic(id: string): boolean` now also accepts `'home'` (returns true), and opening the topic that is already active calls `resetView()` instead of rebuilding; `window.solar.topic(): string` returns `'home'` on the landing; `voice.js` `runAction` handles `name === 'topic'` by calling `window.solar.setTopic(args.id)`, and ignores `select`/`speed`/`pause`/`play`/`reset` when no topic is active.
- DOM: `#landing` (overlay: `<h1 id="landing-title">`, `<p id="landing-prompt">` "Tap Gamma and ask: solar system or human body", `<div id="landing-topics">` with one `<button data-topic="<id>">` per `LANDING_TOPICS`, the unavailable one `disabled` with `title="Coming soon"`); `#home-btn` ("Home") in the controls bar; `<body class="landing">` while no topic is active.
- Behaviour:
  - Start: no hash → landing (no topic built, nothing loaded); a hash resolving via `resolveHash` → that topic directly, `landing` class never shown.
  - `goHome()`: stop tour, clear selection, `time.reset()`, dispose the active topic, empty `bodies`/`byId`/labels, `activeTopic = null`, add `body.landing`, hide the info panel, `#top` and `#controls`, set `window.solar.topic()` to `'home'`.
  - Opening a topic from the landing: remove `body.landing` (orb shrinks to the corner, overlay fades), build the topic, and fly the camera in with `introPosition` over about 1.5 s, driven from the frame loop (any user drag or selection cancels the intro).
  - Render loop returns early (still calling `controls.update()` is not needed) while `activeTopic` is null; every handler that reads `activeTopic` is guarded (selection, reset, toggles, tour, AR `getConfig`/`onEnter`/`onExit`, `window.solar.bodies`).
  - The orb canvas is created at size 300 and sized by CSS variable `--orb-size`: 300px centred on the landing (220px under 700px width), 190px (130px) in the corner, with a 0.8 s width/height/position transition; the Talk button and status line sit directly under it on the landing.
  - `voice.js` `getTopic` keeps returning `window.solar.topic()`, so the server sees `"home"` on the landing.

- [ ] **Step 1: Write the landing overlay, Home button and CSS** (markup and styles first, no behaviour). Quiet buttons: small, low-contrast, same button style as the rest.
- [ ] **Step 2: Implement `goHome`, the landing-aware `setTopic`, the guarded loop and handlers, the camera intro, chip click handlers (using `canOpen`), the Home button, and the `topic` action in `voice.js`.**
- [ ] **Step 3: Build and unit tests.** `npm test` and `npm run build`. Expected: all pass.
- [ ] **Step 4: Verify in headless Edge** (dev server on port 5199 started by you; stop it by port afterwards). DOM dumps with `--dump-dom --virtual-time-budget`:
  - `/` → `body` has class `landing`, `#landing-topics` has two buttons, the Human Body one is `disabled`, `#controls` and `#info` are not visible, no topic built (`#labels` empty), no JS errors in the console log.
  - `/#solar-system` and `/#saturn` → no `landing` class, 9 labels; `/#saturn` shows the Saturn panel.
  - `/#nonsense` → landing.
  - A screenshot of `/` at 1100x700 and at 390x800: orb centred, prompt and the two buttons visible, no overlap.
  State clearly what could not be driven (button clicks, voice, AR, the animated transition).
- [ ] **Step 5: Commit** — "Add landing page with topic transitions and quiet buttons".

---

### Task 4: Documentation and final check

**Files:**
- Modify: `solar-system/README.md`, `voice-server/README.md`

- [ ] **Step 1: Update the READMEs:** the landing flow (opens on Gamma; voice phrases to open a topic and to return; the Home button; the buttons as fallback; no hash means landing, a topic hash skips it), the `topic` action and `topic:"home"` in the voice protocol, and how a new topic gets its landing button (`LANDING_TOPICS` in `src/landing.js`, `NAV`/`COMING_SOON` in `voice-server/topics/__init__.py`).
- [ ] **Step 2: Run everything:** all Python tests listed in Global Constraints plus `test_navigation`, `npm test`, `npm run build`. Expected: all pass; report anything that did not run.
- [ ] **Step 3: Commit** — "Document the landing page".
