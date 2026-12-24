"""Voice commands for the CPU's Build mode. The browser sends the ids of the steps already placed (None when not building),
so the server can speak the right lesson and refuse out-of-order requests without guessing the page state."""
import json
import re
from pathlib import Path

PATH = Path(__file__).resolve().parent.parent.parent / "solar-system" / "src" / "data" / "cpu-build.json"
DATA = json.loads(PATH.read_text(encoding="utf-8"))
STEPS = {s["id"]: s for s in DATA["steps"]}
OPS = ("start", "exit", "undo", "reset", "power", "place")

START = ("start building", "build a pc", "build a computer", "build mode", "lets build", "let's build", "start the build", "assemble a pc", "assemble a computer", "build it myself", "build the computer")
EXIT = ("exit build", "stop building", "leave build", "quit build", "end the build", "end build", "close build")
UNDO = ("undo", "take it off", "remove the last", "take that off")
RESET = ("reset the build", "start the build over", "clear the build", "restart the build", "build again")
NEXT = ("what goes next", "what next", "whats next", "what is next", "next step", "give me a hint", "hint", "what do i do", "what now", "what should i place")
POWER = ("power on", "turn it on", "switch it on", "boot it", "boot up")
PLACE = ("place", "put", "install", "plug in", "plug", "add", "fit", "mount", "insert", "attach", "connect", "apply")
PARTS = [  # (step id, phrases), most specific first
    ("eps", ("8 pin", "eight pin", "cpu power", "eps")),
    ("atx", ("24 pin", "twenty four pin", "atx", "board power", "main power")),
    ("paste", ("thermal paste", "paste", "thermal compound")),
    ("cooler", ("cooler", "heatsink", "heat sink", "fan", "cooling")),
    ("cpu", ("cpu", "processor", "chip")),
    ("ram", ("ram", "memory", "stick", "dimm")),
]


def _norm(t):
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s']", " ", t.lower())).strip()


def _has(t, *phrases):
    return any(re.search(r"\b" + re.escape(p) + r"\b", t) for p in phrases)


def valid_action(args):
    op = args.get("op")
    part = args.get("part")
    slot = args.get("slot")
    if op not in OPS:
        return None
    if part is not None and part not in STEPS:
        return None
    if slot is not None and (not isinstance(slot, str) or not slot.startswith("ram-slot-")):
        return None
    clean = {"op": op}
    if part is not None:
        clean["part"] = part
    if slot is not None:
        clean["slot"] = slot
    return clean


def _next(placed):
    for s in DATA["steps"]:
        if s["id"] not in placed and all(r in placed for r in s["requires"]):
            return s
    return None


def hint(placed):
    s = _next(placed)
    return f"Next: {s['title']}. {s['lesson']}" if s else DATA["complete"]


def _part_step(t, placed):
    for sid, phrases in PARTS:
        if _has(t, *phrases):
            if sid == "ram":
                return "ram-a" if "ram-a" not in placed else "ram-b"
            return sid
    return None


def interpret(t, placed):
    """Returns None (not a build command) or (actions, say, matched). `placed` is None when the page is not in Build mode."""
    if placed is None:
        if _has(t, *START):
            return [("build", {"op": "start"})], [DATA["intro"]], "build-start"
        return None
    if _has(t, *EXIT):
        return [("build", {"op": "exit"})], ["Leaving build mode."], "build-exit"
    if _has(t, *RESET):
        return [("build", {"op": "reset"})], ["Starting the build again from the bare board."], "build-reset"
    if _has(t, *UNDO):
        return [("build", {"op": "undo"})], ["Took the last part off."], "build-undo"
    if _has(t, *POWER):
        if len(placed) == len(DATA["steps"]):
            return [("build", {"op": "power"})], ["Powering on. Watch an instruction run through the chip you built."], "build-power"
        return [], ["It isn't finished yet. " + hint(placed)], "build-hint"
    if _has(t, *PLACE):
        sid = _part_step(t, placed)
        if sid:
            s = STEPS[sid]
            if sid in placed:
                return [], [f"The {s['part']} is already in place. {hint(placed)}"], "build-hint"
            missing = [r for r in s["requires"] if r not in placed]
            if missing:
                return [], [s["wrongOrder"] or f"Place the {STEPS[missing[0]]['part']} first."], "build-order"
            return [("build", {"op": "place", "part": sid})], [s["lesson"]], "build-place"
    if _has(t, *NEXT) or t in ("next", "help"):
        return [], [hint(placed)], "build-hint"
    return None
