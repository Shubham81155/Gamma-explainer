"""CPU voice rules: parts, layers, animations, navigation and phrase collisions. No models needed.
Run from voice-server:  .venv\\Scripts\\python.exe -I tests/test_cpu.py"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
import lesson  # noqa: E402
import topics  # noqa: E402

CPU = topics.get("cpu")
SOLAR = topics.get(None)
LAYERS = [s["id"] for s in CPU.data["systems"]]
COMMANDS = {"layer", "isolate", "animate", "tempo"}


def ask(text, selected=None, topic=None, home=False):
    return lesson.interpret(text, selected, topic or CPU, home)


def first(r):
    a = r.actions[0] if r.actions else None
    return (a["name"], tuple(sorted(a["args"].items()))) if a else None


def says(r):
    return " ".join(r.say).lower()


def names(r):
    return {a["name"] for a in r.actions if a}


checks = []
ok = lambda name, cond: checks.append((name, bool(cond)))

ok("the CPU topic is registered", CPU.id == "cpu" and "cpu" in topics.registered_ids())
ok("it has no time controls", CPU.time_controls is False)
ok("the landing names it", topics.display_name("cpu") == "CPU")

# ---- parts ----
r = ask("what does the ALU do")
ok("'what does the ALU do' selects it and explains", first(r) == ("select", (("id", "alu"),)) and "arithmetic" in says(r))
r = ask("tell me about the control unit")
ok("explaining a part selects it", first(r) == ("select", (("id", "control-unit"),)) and len(r.say) >= 2)
ok("'what is the biggest cache' goes to L3", first(ask("which cache is the biggest")) == ("select", (("id", "l3-cache"),)))
ok("'which cache is the fastest' goes to L1", first(ask("which cache is the fastest")) == ("select", (("id", "l1-cache"),)))
ok("'how big is the die' gives a real size", "millimetres" in says(ask("how big is the die")))
ok("'which layer is the alu in' names the layer", "core internals" in says(ask("which layer is the alu in")))

# ---- layers ----
for text, lid in [("show the cache", "cache"), ("show me the cores", "cores"), ("only the package", "package"), ("show the power and clock", "power-clock"),
                  ("isolate the memory", "memory")]:
    r = ask(text)
    ok(f"{text!r} isolates {lid}", first(r) == ("isolate", (("id", lid),)))
ok("'hide the package' hides the package layer", first(ask("hide the package")) == ("layer", (("id", "package"), ("visible", False))))
ok("'turn on the cache' shows the cache layer", first(ask("turn on the cache")) == ("layer", (("id", "cache"), ("visible", True))))
r = ask("what does the cache do")
ok("'what does the cache do' explains the layer without changing the view", r.matched == "system" and not (names(r) & COMMANDS) and len(r.say) >= 3)
ok("'tell me about the cache' explains without isolating", not (names(ask("tell me about the cache")) & COMMANDS))
for text in ("what is a cache", "what is a cache miss", "what is the cache hit rate", "what is a core", "what are multiple cores"):
    ok(f"{text!r} does not change the view", not (names(ask(text, selected="alu")) & COMMANDS))
ok("'show all the layers' turns every layer on", [a["args"]["id"] for a in ask("show all the layers").actions] == LAYERS)
ok("'show everything' resets", ask("show everything").matched == "reset")

# ---- animations ----
for text, aid in [("run an instruction", "fetch-execute"), ("show the fetch decode execute cycle", "fetch-execute"), ("show the clock", "clock"),
                  ("show a cache miss", "cache"), ("show multicore", "multicore"), ("show all the cores working", "multicore"),
                  ("please show me the clock tick", "clock")]:
    r = ask(text)
    ok(f"{text!r} starts {aid}", first(r) == ("animate", (("id", aid), ("on", True))))
for text in ("stop", "stop the animation", "enough"):
    ok(f"{text!r} stops everything", first(ask(text)) == ("animate", (("id", "all"), ("on", False))))
ok("'stop the clock' stops the clock", first(ask("stop the clock")) == ("animate", (("id", "clock"), ("on", False))))
ok("'faster' raises the tempo", first(ask("faster")) == ("tempo", (("direction", "up"),)))
ok("'slow down' lowers the tempo", first(ask("slow down")) == ("tempo", (("direction", "down"),)))

# ---- parts whose names contain an animation phrase ----
for text, pid in [("show the clock tree", "clock-tree"), ("show the clock wires", "clock-tree"), ("show me an instruction decoder", "instruction-decoder"),
                  ("show the clock generator", "clock"), ("show core 1", "core-1"), ("show core one", "core-1"), ("show core 0", "core-0"),
                  ("show core two", "core-2"), ("show core three", "core-3")]:
    ok(f"{text!r} selects {pid}", first(ask(text)) == ("select", (("id", pid),)))
ok("'make the clock tick faster' changes the tempo", first(ask("make the clock tick faster")) == ("tempo", (("direction", "up"),)))
ok("'show me the cores working on mars' is not an animation", "animate" not in names(ask("show me the cores working on mars")))
ok("'run an instruction now' still starts it", first(ask("run an instruction now")) == ("animate", (("id", "fetch-execute"), ("on", True))))

# ---- the full part list ----
for text, pid in [("what does the FPU do", "fpu"), ("what is branch prediction", "branch-predictor"), ("where is the chipset", "chipset"), ("tell me about the BIOS", "bios-chip"),
                  ("show the battery", "battery"), ("what does the PCIe slot do", "pcie-x16"), ("tell me about the reorder buffer", "reorder-buffer"),
                  ("what is the TLB", "tlb"), ("show the memory controller", "memory-controller"), ("what does the load store unit do", "load-store"),
                  ("tell me about the integrated graphics", "integrated-graphics"), ("what is the thermal paste", "thermal-paste"), ("show me the vector unit", "vector-unit"),
                  ("where is the lever", "retention-lever"), ("tell me about the rear ports", "rear-io"), ("show the m2 slot", "m2-slot"), ("what are the chokes", "vrm-chokes"),
                  ("show the vrm", "vrm-mosfets"), ("show the fan", "fan"), ("what does the heatsink do", "heatsink"), ("where is the cpu fan header", "fan-header"), ("show the vrm heatsink", "vrm-heatsink"), ("tell me about the ring", "ring-interconnect")]:
    ok(f"{text!r} selects {pid}", first(ask(text)) == ("select", (("id", pid),)))
ok("'what does the FPU do' explains it", "decimal" in says(ask("what does the FPU do")))
ok("'show the cooling' isolates the cooling layer", first(ask("show the cooling")) == ("isolate", (("id", "cooling"),)))
ok("'hide the I/O' hides the I/O layer", first(ask("hide the I/O")) == ("layer", (("id", "io"), ("visible", False))))
ok("'show the core internals' isolates them", first(ask("show the core internals")) == ("isolate", (("id", "core-internals"),)))
ok("'which layer is the chipset in' names the I/O layer", "i/o" in says(ask("which layer is the chipset in")))
ok("'show all the layers' turns on all eight", len([a for a in ask("show all the layers").actions]) == 8)
ok("'which cache is the fastest' still goes to L1 data", first(ask("which cache is the fastest")) == ("select", (("id", "l1-cache"),)))

# ---- phrases that must NOT be commands ----
for text in ("the fan is loud", "why is the bus slow", "my battery is dead", "the chipset is hot", "what is a branch", "the board is green", "my computer is slow", "why is the clock important", "what is a clock cycle", "how fast is the clock", "tell me about mars",
             "what is the heart", "does the cache run out", "how many cores can a cpu have"):
    ok(f"{text!r} is not a command", not (names(ask(text)) & COMMANDS))
ok("a bare 'clock' selects the part, it does not animate", first(ask("clock")) == ("select", (("id", "clock"),)))

# ---- navigation ----
for text in ("open the CPU", "show me the processor", "take me to the cpu", "cpu"):
    r = ask(text, topic=SOLAR)
    ok(f"{text!r} opens the cpu from the solar system", first(r) == ("topic", (("id", "cpu"),)))
r = ask("open the cpu", home=True)
ok("'open the cpu' works from the landing", first(r) == ("topic", (("id", "cpu"),)))
r = ask("open the solar system")
ok("'open the solar system' works from the cpu", first(r) == ("topic", (("id", "solar-system"),)))
ok("the CPU's commands mean nothing in the solar system", not (names(ask("show the cache", topic=SOLAR)) & COMMANDS))
ok("an action for a missing layer is refused", lesson.validate_action("isolate", {"id": "heart"}, CPU) is None)
ok("an unknown animation is refused", lesson.validate_action("animate", {"id": "nope", "on": True}, CPU) is None)
ok("the prompt for the language model lists the CPU animations", "fetch-execute" in lesson.intent_system_prompt(CPU))

bad = [n for n, good in checks if not good]
if bad:
    print("FAIL:\n  " + "\n  ".join(bad))
    sys.exit(1)
print(f"OK: {len(checks)} checks")
