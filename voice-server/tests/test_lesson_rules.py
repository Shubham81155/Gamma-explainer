"""Characterization test: pins how the scripted solar-system rules answer today.

Run from voice-server:  .venv\\Scripts\\python.exe -I tests/test_lesson_rules.py
Exit code is non-zero if any row differs. Needs no models. Each row is
(text, selected, expected matched rule, expected first action name or None, expected select id or None).
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import lesson  # noqa: E402

ROWS = [
    ("Show me Saturn.", None, "select", "select", "saturn"),
    ("How many moons does Jupiter have?", None, "attr:moons", "select", "jupiter"),
    ("how long is a year on Neptune", None, "attr:orbit", "select", "neptune"),
    ("tell me about Mars", None, "explain", "select", "mars"),
    ("what about its day", "venus", "attr:day", None, None),
    ("Why is it so hot?", "venus", "fact-lookup", None, None),
    ("pause the simulation", None, "pause", "pause", None),
    ("make it go faster", None, "speed-up", "speed", None),
    ("slow down", None, "speed-down", "speed", None),
    ("resume", None, "play", "play", None),
    ("reset the view", None, "reset", "reset", None),
    ("how many moons", None, "need-target", None, None),
    ("hello", None, "greeting", None, None),
    ("what can you do", None, "help", None, None),
    ("Which planet has the shortest day in the solar system?", None, "superlative", "select", "jupiter"),
    ("which planet has the most moons", None, "superlative", "select", "saturn"),
    ("Why does Venus spin backwards compared to Earth?", None, "why-fact", "select", "venus"),
    ("tell me a joke", None, "llm", None, None),
    ("take me to Mars please", None, "select", "select", "mars"),
    ("stop", None, "pause", "pause", None),
    ("tell me about the sun", None, "explain", "select", "sun"),
]

failures = []
for text, sel, matched, act, sel_id in ROWS:
    r = lesson.interpret(text, sel)
    first = r.actions[0] if r.actions else None
    got = (r.matched, first["name"] if first else None, first["args"].get("id") if first and first["name"] == "select" else None)
    want = (matched, act, sel_id)
    if got != want:
        failures.append(f"{text!r} (selected={sel!r}): got {got}, want {want}")

# 'tell me more' rows check the Reply flags rather than actions
for text, sel, body in [("tell me more about the sun", "sun", "sun"), ("tell me more", None, ""), ("what else", "mars", "mars")]:
    r = lesson.interpret(text, sel)
    if (r.matched, r.more, r.body) != ("more", True, body):
        failures.append(f"{text!r}: got {(r.matched, r.more, r.body)}, want {('more', True, body)}")

r = lesson.interpret("tell me a joke")
if not r.need_llm:
    failures.append("'tell me a joke' should set need_llm")

if failures:
    print("FAIL")
    print("\n".join(failures))
    sys.exit(1)
print(f"OK: {len(ROWS) + 3} rows")
