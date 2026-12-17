# Topic-Agnostic Refactor (Phase A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the explainer topic-agnostic so a second topic (the Human Body, Phases B and C) can be added without touching shared code. After this phase the app still shows only the solar system, and behaves exactly as before.

**Architecture:** A topic is a data JSON + a front-end scene module + a Python rules module. The voice server picks the topic from a `topic` field the browser sends with each request (stateless, defaults to `solar-system`). The browser shell (renderer, camera, selection, labels, tour, AR, orb, voice) stays shared; only the scene builder, info-panel rows and AR settings differ per topic.

**Tech Stack:** Three.js + Vite (front end), Python 3 websockets server with scripted rules + local Ollama + SQLite memory (back end). No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-17-human-body-topic-design.md` (revision 3 plus AR/MR). This plan implements Phase A only. Phases B (static body, voice, AR) and C (animations) get their own plans after this one is done. The earlier 10-organ plan is replaced by this file.

## Global Constraints
- Solar system behaviour must not change: same data, same voice answers, same AR placement and scale. The Task 1 characterization test passes unchanged after every later task.
- Everything stays local; no new network calls. No new npm or pip dependencies.
- Voice actions stay whitelisted and validated against the **active topic's** ids. Time actions (`speed`, `pause`, `play`) exist only where `Topic.time_controls` is true.
- Commit steps run only once the user has OK'd committing (none requested yet). Commit by explicit path.
- Windows Smart App Control notes in `voice-server/README.md` still apply. Do not work around them.
- Run Python tests with `.venv\Scripts\python.exe -I tests/<file>.py` from `D:\p1\voice-server`. Front-end pure-logic tests use `npm test` (`node --test`) from `D:\p1\solar-system`.

## Review Focus
1. Missing or unknown `topic` in a voice message (older client, typo): treated as `solar-system`, no crash.
2. A `select` action for an id that belongs to another topic is rejected, including on the LLM-intent path.
3. Memory greeting or "what do you remember" when the last remembered body id is unknown to the active topic: no `KeyError`.
4. A topic that loads no textures (the future body topic) must not leave the loading overlay stuck: the overlay hides when nothing is pending.
5. Topic switch while something is selected, a tour is running, or the sim is paused: selection, labels, tour timer, info panel and leftover meshes are all cleared; an unknown `#hash` is ignored.

---

### Task 1: Characterization test for solar-system voice rules

**Files:**
- Create: `voice-server/tests/test_lesson_rules.py`

**Interfaces:**
- Consumes: current `lesson.interpret(text: str, selected: str | None = None) -> Reply` (fields `matched`, `actions`, `say`, `more`, `body`, `need_llm`).
- Produces: a failing-on-regression safety net. Later tasks must keep `lesson.interpret(text, selected)` valid with two positional arguments.

- [ ] **Step 1: Write the test.** An assert-based script (exit non-zero on failure) with a table of `(text, selected, expected_matched, expected_first_action_name_or_None)`. Cover every row of the existing print script in `tests/test_lesson.py`, plus: `pause`, `play`, faster (`speed-up`), slower (`speed-down`), reset, `help`, greeting, "which planet has the most moons" (`superlative`, select `jupiter`), "tell me more about the sun" with selected `sun` (`more`, `more=True`, `body == 'sun'`), "tell me a joke" (`llm`, `need_llm`).
- [ ] **Step 2: Run it against the unmodified code.** `.venv\Scripts\python.exe -I tests/test_lesson_rules.py` → exit 0. If a row fails, correct the expectation to the real current output (this characterizes existing behaviour, it is not a spec).
- [ ] **Step 3: Commit** `voice-server/tests/test_lesson_rules.py` — "Add characterization test for solar-system voice rules".

---

### Task 2: Topic registry and a topic-parameterized `lesson.py`

**Files:**
- Create: `voice-server/topics/__init__.py`, `voice-server/topics/base.py`, `voice-server/topics/solar_system.py`, `voice-server/tests/test_topics.py`
- Modify: `voice-server/lesson.py`

**Interfaces:**
- Produces, in `topics/base.py`:
  ```python
  @dataclass(frozen=True)
  class Topic:
      id: str; title: str; data: dict; bodies: dict   # bodies: id -> body dict (from data["bodies"])
      noun: str                                        # "planet" / "organ", for spoken prompts
      attrs: list                                      # [(kind, phrases_tuple)] attribute-question kinds
      attribute_answer: Callable[[str, dict], str | None]
      superlative: Callable[[str], tuple[dict, str] | None]   # normalized text -> (body, sentence) or None
      stt_prompt: str; not_sure: str
      greeting: str; help_say: list[str]; reset_say: str
      time_controls: bool
  ```
- Produces, in `topics/__init__.py`: `DEFAULT_TOPIC_ID = "solar-system"`; `register(topic: Topic) -> None`; `get(topic_id: str | None) -> Topic` (unknown or `None` → default topic); `all_topics() -> list[Topic]`; `find_body(body_id: str) -> dict | None` (searches every registered topic).
- Produces, in `lesson.py`: `validate_action(name: str, args: dict | None, topic: Topic | None = None) -> dict | None`; `interpret(text: str, selected: str | None = None, topic: Topic | None = None) -> Reply`; `body_in(t: str, topic: Topic) -> str | None` (replaces `_planet_in`); `_split_sentences` and `_norm` unchanged. Module-level `LESSON`, `BODIES`, `PLANETS` are removed. `topic=None` means the default topic.
- `interpret` must treat an `attribute_answer` that returns `None` as "no answer" and fall through to the later rules (fact lookup), not crash.

- [ ] **Step 1: Write `tests/test_topics.py`.** Assertions: `topics.get(None).id == "solar-system"`; `topics.get("nonsense").id == "solar-system"`; `topics.find_body("saturn")["name"] == "Saturn"`; `topics.find_body("zzz") is None`; `lesson.validate_action("select", {"id": "saturn"}, topics.get(None)) is not None`; a `select` of an unknown id → `None`; `speed up` valid for solar. Register a **test-only stub topic** (id `stub`, one body `foo`, `time_controls=False`, `attribute_answer` always `None`) and assert: `validate_action("select", {"id": "saturn"}, stub) is None`; `validate_action("select", {"id": "foo"}, stub)` valid; `validate_action("speed", {"direction": "up"}, stub) is None`; `interpret("how big is foo", None, stub)` does not raise and does not match an `attr:` rule.
- [ ] **Step 2: Run it.** Expect FAIL (`No module named 'topics'`).
- [ ] **Step 3: Implement the registry and the solar topic.** Move `attribute_answer`, `ATTRS`, `_superlative` and the planet-specific strings (greeting, help text, reset line, `not_sure` = the current `NOT_SURE`, `stt_prompt` = the current `STT_PROMPT`) from `lesson.py`/`server.py` into `topics/solar_system.py`, loading `solar-system/src/data/solar-system.json`, registering at import. Make `interpret` and `validate_action` read everything topic-specific from the `Topic`, and skip the speed/pause/play rules when `time_controls` is false.
- [ ] **Step 4: Run all Python tests.** `test_topics.py` and `test_lesson_rules.py` pass; `test_lesson.py` and `test_memory.py` still run.
- [ ] **Step 5: Commit** the new and changed files — "Introduce topic registry; parameterize lesson rules by topic".

---

### Task 3: Route voice requests by topic in `server.py`

**Files:**
- Modify: `voice-server/server.py`
- Create: `voice-server/tests/test_topic_routing.py`

**Interfaces:**
- Consumes: `topics.get`, `topics.find_body`, `lesson.interpret(..., topic)`, `lesson.validate_action(..., topic)`, `lesson.body_in`.
- Protocol (update the docstring at the top of `server.py`): `utterance.end` and `text` messages gain an optional `"topic": "<topic id>"`. Absent or unknown means `solar-system`.
- Produces: `Session.handle(self, source, selected, topic_id)`; `llm_blocking(text, selected, topic, recent=())`; `more_blocking(body, heard, topic)`; `stt_blocking(pcm, prompt)`; `intent_system_prompt(topic: Topic) -> str`; `memory_body_name(body_id: str) -> str | None`. If importing `server` loads models, put the last two in `lesson.py` instead and test them there.

- [ ] **Step 1: Write `test_topic_routing.py`** (no models). Using the stub topic from Task 2 (move the stub into a shared `tests/_stub_topic.py` if needed): `intent_system_prompt(solar)` lists exactly the solar ids and none of `foo`; `intent_system_prompt(stub)` lists `foo` and none of the planets; `memory_body_name("saturn") == "Saturn"`, `memory_body_name("foo") == "Foo"`'s name, `memory_body_name("zzz") is None`; `topics.get("unknown-topic").id == "solar-system"`.
- [ ] **Step 2: Run it.** Expect FAIL.
- [ ] **Step 3: Implement.** Replace every use of `lesson.BODIES`, `lesson._planet_in`, `lesson.LESSON`, `STT_PROMPT` and the hard-coded `INTENT_SYS` / `NOT_SURE` and "Solar System" wording in `RAG_SYS` with topic-derived values. The knowledge base (`KB`) is used only when the topic is `solar-system`; for other topics skip retrieval, go to the intent call, then `topic.not_sure`. "Tell me more" with no KB keeps its existing "I don't have any more details on that." reply. `on_message` reads `d.get("topic")` and passes `topics.get(...)` down. Memory lookups of a remembered body id use `topics.find_body` (Review Focus 3).
- [ ] **Step 4: Run all Python tests, then a protocol check.** Start the server (`.venv\Scripts\python.exe server.py`) and run a throwaway client from the scratchpad directory (not the repo) that sends `{"type":"text","text":"show me Mars","topic":"solar-system"}`, then the same with no `topic`, then with `"topic":"bogus"`; all three must produce `action select mars` and a `say`. Stop only the server you started.
- [ ] **Step 5: Commit** — "Route voice requests by topic".

---

### Task 4: Front-end topic interface; move the solar system behind it; per-topic AR settings

**Files:**
- Create: `solar-system/src/topics/registry.js`, `solar-system/src/topics/solar-system.js`, `solar-system/test/registry.test.js`
- Modify: `solar-system/src/main.js`, `solar-system/src/ar.js`, `solar-system/src/voice.js`, `solar-system/index.html`, `solar-system/package.json` (add `"test": "node --test test/"`)

**Interfaces:**
- Produces, in `registry.js` (pure, no Three import):
  ```js
  export const TOPIC_META = [{ id: 'solar-system', aliases: ['solar'], bodyIds: [...] }];   // body ids from solar-system.json
  export function resolveHash(hash: string, topics = TOPIC_META)
    : { topicId: string, bodyId: string | null } | null
  ```
  `"#solar"` or `"#solar-system"` → `{topicId:'solar-system', bodyId:null}`; `"#saturn"` → solar topic + `saturn`; `""`, `"#"`, `"#nonsense"` → `null`.
- Produces, in `topics/solar-system.js`: `export function createSolarSystemTopic(env): Topic` where
  ```js
  env = { THREE, world, camera, scene, tex, renderer }
  Topic = { id: 'solar-system', title: string, notes: string, data,
            bodies: { def, mesh, radius }[],             // selectable things
            home: { pos: Vector3, target: Vector3 },
            timeControls: boolean,                        // shows speed/play/orbit-toggle controls
            infoRows(def): [string, string][],            // the info-panel table
            focusDistance(body): number,                  // camera distance when focused
            update(dt: number, state: { paused: boolean, daysPerSec: number }): void,
            setOrbitsVisible(v: boolean): void,
            ar: { scale: number, lift: number, onEnter(): void, onExit(): void },   // solar: scale 0.006, lift 0.12, the AR_BOOST logic
            dispose(): void }                             // removes everything it added to `world`/`scene`; frees geometry, materials and textures
  ```
- Changes in `ar.js`: `createAR({ ..., getConfig })` where `getConfig(): { scale: number, lift: number }` replaces the hard-coded `SCALE` and `LIFT`; `onEnter`/`onExit` delegate to the active topic's `ar` hooks. Solar values stay `0.006` and `0.12`.
- `main.js` keeps: renderer, controls, selection (`select`, `clearSelection`, `resetView`), raycast, labels, tour, resize, loop, orb, voice, collapsible controls bar. It owns `activeTopic` and `setTopic(id: string): void` that stops the tour, clears selection, disposes the old topic, builds the new one, rebuilds labels, updates the header title and notes, shows or hides the time controls, resets the camera to `home`, and re-runs the loading-overlay check. With only one topic registered, `setTopic` is exercised on load.
- `window.solar` keeps `select`, `reset`, `setSpeed`, `pause`, `bodies`, `selected`, `speedBy` and gains `topic(): string` and `setTopic(id)`.
- `voice.js`: `createVoice({ orb, getSelected, getTopic, ui })`; `getTopic(): string` is added as `topic` to every `utterance.end` message. `main.js` passes `getTopic: () => window.solar.topic()`.

- [ ] **Step 1: Write `test/registry.test.js`** for `resolveHash`: the cases above (`#solar`, `#solar-system`, `#saturn`, empty, `#`, `#nonsense`) (Review Focus 5).
- [ ] **Step 2: Run `npm test`.** Expect FAIL (module missing).
- [ ] **Step 3: Implement `registry.js`.** Run `npm test`; expect PASS.
- [ ] **Step 4: Extract the solar scene.** Move body building, the Moon, orbit lines, texture loading, per-frame orbit and spin updates, the planet rows of `fillInfo`, the star background and the AR boost logic from `main.js` into `topics/solar-system.js` with no behaviour change. The star background belongs to the topic (set on build, cleared on dispose; AR clears and restores it through `ar.onEnter/onExit`).
- [ ] **Step 5: Make the loading overlay topic-safe.** Hide `#loading` when the `LoadingManager` finishes **or** right after a topic is built if nothing is pending (`manager.itemsLoaded === manager.itemsTotal`), so a texture-free topic never leaves it stuck (Review Focus 4).
- [ ] **Step 6: Parameterize `ar.js` and `voice.js`** as specified above.
- [ ] **Step 7: Verify nothing changed.** `npm run build` and `npm test` pass. Start `npm run dev` and in the browser confirm: planets orbit; clicking Saturn opens the panel with Radius, Distance and Moons rows; Tour steps through bodies and stops on Reset; `/#saturn` deep link works; `/#nonsense` shows the normal view; Reset view works. With the voice server running, "show me Mars" selects Mars. If an Android phone is available, confirm AR places the solar system at the same size as before; otherwise state that AR was not checked on a device.
- [ ] **Step 8: Commit** — "Extract solar system into a topic module; per-topic AR settings".

---

### Task 5: Documentation

**Files:**
- Modify: `solar-system/README.md`, `voice-server/README.md`

- [ ] **Step 1: Update the READMEs.** Describe how to add a topic (data JSON + `src/topics/<id>.js` + `voice-server/topics/<id>.py`, then register in `registry.js` and `topics/__init__.py`), the `topic` field in the voice protocol (absent or unknown → `solar-system`), the `window.solar.topic()` / `setTopic()` hooks, the per-topic AR settings, and that knowledge-base retrieval is solar-system only.
- [ ] **Step 2: Run the full check.** Python: `test_lesson_rules.py`, `test_topics.py`, `test_topic_routing.py`, `test_memory.py`; front end: `npm test`, `npm run build`. All pass; report any that did not run.
- [ ] **Step 3: Commit** — "Document topics".
