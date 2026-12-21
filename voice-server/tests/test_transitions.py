"""Spoken transition lines, loose-phrase routing prompt, bridges and suggestions. No models needed.
Run from voice-server:  .venv\\Scripts\\python.exe -I tests/test_transitions.py"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import lesson  # noqa: E402
import topics  # noqa: E402

solar, cpu = topics.get("solar-system"), topics.get("cpu")
checks = []


def first(r):
    a = r.actions[0] if r.actions else None
    return (a["name"], a["args"].get("id")) if a else None


r = lesson.interpret("open the cpu", None, solar)
checks.append(("opening the CPU speaks its intro", r.matched == "open-topic" and r.say == [topics.intro("cpu")] and "inside a computer" in r.say[0]))
r = lesson.interpret("take me to the solar system", None, cpu)
checks.append(("opening the solar system speaks its intro", r.say == [topics.intro("solar-system")]))
checks.append(("intro falls back for an unknown id", topics.intro("nope") == "Okay."))

r = lesson.interpret("show me the same idea in the cpu", None, solar)
checks.append(("bridge opens the CPU with a bridge line", r.matched == "bridge" and first(r) == ("topic", "cpu") and "clock" in r.say[0]))
r = lesson.interpret("show me the same idea in the cpu", None, cpu)
checks.append(("bridge to the open topic is not a bridge", r.matched != "bridge"))

r = lesson.interpret("what should i see next", None, solar, visited={"solar-system"})
checks.append(("suggest proposes the unseen CPU, no action", r.matched == "suggest" and not r.actions and "CPU" in r.say[0]))
r = lesson.interpret("what next", None, solar, visited={"solar-system", "cpu"})
checks.append(("suggest with everything seen says so", r.matched == "suggest" and "everything" in r.say[0]))
r = lesson.interpret("what next", None, solar, home=True)
checks.append(("suggest on the landing works", r.matched == "suggest"))

p = lesson.intent_system_prompt(solar)
checks.append(("intent prompt offers topic ids and descriptions", '"action":"topic"' in p and "cpu" in p and "processor chip" in p and "home" in p))
checks.append(("invented topic id is rejected", lesson.validate_action("topic", {"id": "ocean"}, solar) is None))
checks.append(("registered topic id is accepted", lesson.validate_action("topic", {"id": "cpu"}, solar) is not None))
checks.append(("topic_of maps a body to its topic", topics.topic_of("alu") in (None, "cpu") and topics.topic_of("earth") == "solar-system"))

bad = [n for n, ok in checks if not ok]
for n, ok in checks:
    print(("ok   " if ok else "FAIL ") + n)
sys.exit(1 if bad else 0)
