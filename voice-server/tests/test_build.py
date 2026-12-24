"""CPU Build mode voice commands. No models needed.
Run from voice-server:  .venv\\Scripts\\python.exe -I tests/test_build.py"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import lesson  # noqa: E402
import topics  # noqa: E402
from topics import cpu_build  # noqa: E402

cpu = topics.get("cpu")
checks = []


def ask(text, build=None, **kw):
    return lesson.interpret(text, None, cpu, build=build, **kw)


def act(r):
    a = r.actions[0] if r.actions else None
    return (a["args"].get("op"), a["args"].get("part")) if a and a["name"] == "build" else None


for phrase in ("start building", "let's build a pc", "build mode"):
    r = ask(phrase)
    checks.append((f"{phrase!r} starts build mode", r.matched == "build-start" and act(r) == ("start", None)))
checks.append(("build phrases do nothing outside the CPU topic", lesson.interpret("start building", None, topics.get("solar-system")).matched != "build-start"))
checks.append(("not in build mode: placing is not a build command", not ask("place the cpu").matched.startswith("build")))

r = ask("place the cpu", build=[])
checks.append(("place the CPU", r.matched == "build-place" and act(r) == ("place", "cpu") and "triangle" in r.say[0]))
r = ask("put the cooler on", build=[])
checks.append(("out-of-order cooler is refused and sends no action", r.matched == "build-order" and not r.actions and "paste" in r.say[0].lower()))
r = ask("install the ram", build=["cpu", "paste", "cooler"])
checks.append(("first RAM request is stick 1", act(r) == ("place", "ram-a")))
r = ask("install the ram", build=["cpu", "paste", "cooler", "ram-a"])
checks.append(("second RAM request is stick 2", act(r) == ("place", "ram-b")))
r = ask("plug in the 24 pin", build=[])
checks.append(("24-pin plug", act(r) == ("place", "atx")))
r = ask("plug in the 8 pin cpu power", build=["atx"])
checks.append(("8-pin plug", act(r) == ("place", "eps")))
r = ask("what goes next", build=["cpu"])
checks.append(("what goes next speaks the next lesson", r.matched == "build-hint" and "paste" in r.say[0].lower() and not r.actions))
checks.append(("undo", act(ask("undo", build=["cpu"])) == ("undo", None)))
checks.append(("reset", act(ask("reset the build", build=["cpu"])) == ("reset", None)))
checks.append(("exit", act(ask("exit build mode", build=["cpu"])) == ("exit", None)))
r = ask("power on", build=["cpu"])
checks.append(("power on before the build is done gives a hint", r.matched == "build-hint" and not r.actions))
done = [s["id"] for s in cpu_build.DATA["steps"]]
checks.append(("power on when done", act(ask("power on", build=done)) == ("power", None)))

checks.append(("build action validator rejects bad ops and parts", cpu_build.valid_action({"op": "explode"}) is None and cpu_build.valid_action({"op": "place", "part": "gpu"}) is None))
checks.append(("build action validator accepts a good one", cpu_build.valid_action({"op": "place", "part": "cpu"}) == {"op": "place", "part": "cpu"}))
checks.append(("topic validates build through the action table", lesson.validate_action("build", {"op": "bogus"}, cpu) is None))

bad = [n for n, ok in checks if not ok]
for n, ok in checks:
    print(("ok   " if ok else "FAIL ") + n)
sys.exit(1 if bad else 0)
