"""CPU topic: wording, part lookups, superlatives and the layer / isolate / animation commands, all from cpu.json."""
import json
import re
from pathlib import Path

from . import cpu_build
from .base import Topic, has

DATA_PATH = Path(__file__).resolve().parent.parent.parent / "solar-system" / "src" / "data" / "cpu.json"
DATA = json.loads(DATA_PATH.read_text(encoding="utf-8"))
BODIES = {b["id"]: b for b in DATA["bodies"]}
SYSTEMS = {s["id"]: s for s in DATA["systems"]}


def _norm(t):
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s']", " ", t.lower())).strip()


def _word(t, phrase):
    return re.search(r"\b" + re.escape(phrase) + r"\b", t) is not None


# ---------------- attribute questions about one part ----------------
ATTRS = [
    ("layer", ("what layer", "which layer", "what layers", "which layers", "part of which", "belong to")),
    ("where", ("where is", "where are", "where's", "where can i find", "where do i find")),
    ("size", ("how big", "how large", "how small", "what size", "how long")),
    ("function", ("what does", "what do the", "what is the job", "what is the function", "function of", "job of", "what's the job", "what's it for", "what is the purpose")),
]


def attribute_answer(kind, b):
    n = b["name"].lower()
    if kind == "function":
        return b["summary"]
    if kind == "layer":
        names = [SYSTEMS[s]["name"].lower() for s in b["systems"]]
        return f"The {n} is in the {' and the '.join(names)} layer."
    if kind == "where":
        return f"The {n} is in the {SYSTEMS[b['systems'][0]]['name'].lower()} layer. Tap it in the model to see exactly where."
    if kind == "size":
        return f"In a real computer the {n} is about {b['sizeMm']} millimetres across. This model is a simplified drawing and not to scale."
    return None


# ---------------- superlatives ----------------
def superlative(t):
    if has(t, "fastest") and has(t, "cache", "memory"):
        return BODIES["l1-cache"], "The L1 cache is the fastest cache, and also the smallest."
    if has(t, "biggest", "largest", "bigger", "largest") and has(t, "cache"):
        return BODIES["l3-cache"], "The L3 cache is the largest cache, and the slowest of the three."
    if has(t, "smallest") and has(t, "cache"):
        return BODIES["l1-cache"], "The L1 cache is the smallest cache, and the fastest."
    return None


# ---------------- layers: layer / isolate commands ----------------
def _forms(s):
    name = _norm(s["name"])
    return {name, s["id"].replace("-", " "), *( _norm(a) for a in s.get("aliases", []))}


SYSTEM_FORMS = sorted(((f, sid) for sid, s in SYSTEMS.items() for f in _forms(s) if f), key=lambda c: -len(c[0]))
HIDE = ("hide", "remove", "turn off", "switch off", "take away", "get rid of")
ON = ("turn on", "switch on", "add", "bring back", "put back", "include")
SHOW = ("show", "show me", "display", "isolate", "only", "just", "highlight", "focus on", "view", "switch to")
EXPLAIN = ("tell me about", "explain", "describe", "what is", "what's", "what are", "what does", "what do", "teach me about", "learn about")
ALL_LAYERS = ("all the layers", "all layers", "every layer", "all the systems", "all systems")

# ---------------- animations ----------------
ANIMATIONS = {
    "fetch-execute": ("run an instruction", "run instruction", "execute an instruction", "fetch decode execute", "fetch decode execute cycle",
                      "fetch execute", "instruction cycle", "an instruction", "the fetch decode execute cycle"),
    "clock": ("clock tick", "clock ticks", "the clock tick", "the clock"),
    "cache": ("a cache miss", "cache miss", "cache hit", "cache hits", "cache misses", "cache hit vs miss", "cache hit versus miss", "hit and miss"),
    "multicore": ("multicore", "multi core", "all the cores working", "all cores working", "the cores working", "cores working", "multiple cores", "all the cores"),
}
ANIM_NAMES = {"fetch-execute": "fetch decode execute cycle", "clock": "clock tick", "cache": "cache hit and miss", "multicore": "multicore animation"}
BARE_OK = {"the clock"}                       # a part name on its own selects the part; it never starts an animation
LEAD = r"^(?:(?:please|ok|okay|now|can you|could you|would you|i want to|i would like to|let's|lets) )*"
START = ("start", "show me", "show", "play", "begin", "animate", "run", "watch", "see", "let me see", "i want to see", "demonstrate", "make")
STOP = ("stop", "pause", "freeze", "halt")
STOP_ALL_REST = {"", "all", "everything", "it", "all of it", "the animation", "the animations", "animation", "animations"}
TEMPO_UP = ("faster", "speed up", "speed it up", "quicker", "go faster", "make it faster", "a bit faster")
TEMPO_DOWN = ("slower", "slow down", "slow it down", "go slower", "make it slower", "a bit slower")


def _command(t):
    return re.sub(r" please$", "", re.sub(LEAD, "", t))


def _starts(c, verbs):
    for v in sorted(verbs, key=len, reverse=True):
        if c == v or c.startswith(v + " "):
            return v
    return None


def _animation_in(t):
    best = None
    for aid, aliases in ANIMATIONS.items():
        for a in aliases:
            if _word(t, a) and (best is None or len(a) > len(best[1])):
                best = (aid, a)
    return best[0] if best else None


_FILLER = r"(?:(?:me|the|a|an|my|it|this|that) )*"


def _animation_command(c):
    """The animation a sentence asks for, or None. The sentence must be just a start verb, fillers and the animation phrase, so a
    part name that contains the phrase ("the clock tree") or a longer sentence ("the cores working on mars") is never a command."""
    start = "|".join(re.escape(v) for v in sorted(START, key=len, reverse=True))
    for aid, aliases in ANIMATIONS.items():
        alt = "|".join(re.escape(a) for a in sorted(aliases, key=len, reverse=True))
        if re.fullmatch(rf"(?:{start}) {_FILLER}(?:{alt})(?: now| again)?", c) or c in {a for a in aliases if a not in BARE_OK}:
            return aid
    return None


def animation_rules(t):
    """Start / stop an animation or change its tempo. Only imperative sentences count, so questions fall through."""
    c = _command(t)
    if c in ("enough", "that is enough", "thats enough", "that's enough"):
        return [("animate", {"id": "all", "on": False})], ["Everything stopped."], "animate-stop"
    word = _starts(c, STOP)
    if word:
        rest = c[len(word):].strip()
        rest = re.sub(r"^(?:the )", "", rest) if _animation_in(rest) is None else rest
        aid = _animation_in(rest)
        if aid:
            return [("animate", {"id": aid, "on": False})], [f"Stopping the {ANIM_NAMES[aid]}."], "animate-stop"
        if rest in STOP_ALL_REST:
            return [("animate", {"id": "all", "on": False})], ["Everything stopped."], "animate-stop"
    if c in TEMPO_UP or (_starts(c, ("make", "go", "run")) and c.endswith(" faster")):
        return [("tempo", {"direction": "up"})], ["Faster."], "tempo"
    if c in TEMPO_DOWN or (_starts(c, ("make", "go", "run")) and c.endswith(" slower")):
        return [("tempo", {"direction": "down"})], ["Slower."], "tempo"
    aid = _animation_command(c)
    if aid:
        return [("animate", {"id": aid, "on": True})], [f"Showing the {ANIM_NAMES[aid]}."], "animate"
    return None


def rules(t, topic, mentioned, form):
    """Animation commands, then whole layers. Returns None, or (actions, say, matched)."""
    anim = animation_rules(t)
    if anim:
        return anim
    if has(t, *ALL_LAYERS) and (has(t, *SHOW, *ON) or t in ALL_LAYERS):
        return [("layer", {"id": sid, "visible": True}) for sid in SYSTEMS], ["Showing every layer."], "layers-all"
    found = next(((sid, f) for f, sid in SYSTEM_FORMS if re.search(r"\b" + re.escape(f) + r"\b", t)), None)
    if not found:
        return None
    sid, sform = found
    if mentioned and not (form == sform or (form in sform and sform not in form)):
        return None                       # a sentence that names a part is about that part; the part rules answer
    s = SYSTEMS[sid]
    name = s["name"].lower()
    if has(t, *HIDE):
        return [("layer", {"id": sid, "visible": False})], [f"Hiding the {name} layer."], "layer"
    if has(t, *ON):
        return [("layer", {"id": sid, "visible": True})], [f"Showing the {name} layer."], "layer"
    if has(t, *EXPLAIN):
        if mentioned and form == sform:
            return None
        rest = t
        for p in sorted(EXPLAIN, key=len, reverse=True):
            rest = re.sub(r"\b" + re.escape(p) + r"\b", " ", rest, count=1)
        rest = re.sub(r"\b(?:a|an|the|all|about|do|does|work|works|mean|means)\b", " ", rest)
        if " ".join(rest.split()) != sform:
            return None                   # "what is a cache miss": a question about something more specific than the layer
        return [], [s["summary"]] + list(s["facts"]), "system"
    if has(t, *SHOW):
        return [("isolate", {"id": sid})], [f"Showing the {name}.", s["summary"]], "isolate"
    return None


def _animate(args):
    aid, on = args.get("id"), args.get("on")
    if not isinstance(aid, str) or not isinstance(on, bool):
        return None
    if aid == "all":
        return {"id": "all", "on": False} if on is False else None
    return {"id": aid, "on": on} if aid in ANIMATIONS else None


def _tempo(args):
    d = args.get("direction")
    return {"direction": d} if d in ("up", "down") else None


def _layer(args):
    sid, vis = args.get("id"), args.get("visible")
    return {"id": sid, "visible": vis} if isinstance(sid, str) and sid in SYSTEMS and isinstance(vis, bool) else None


def _isolate(args):
    sid = args.get("id")
    return {"id": sid} if isinstance(sid, str) and sid in SYSTEMS else None


_layer_names = ", ".join(s["name"].lower() for s in DATA["systems"])

TOPIC = Topic(
    id="cpu", title=DATA["title"], data=DATA, bodies=BODIES, noun="part",
    attrs=ATTRS, attribute_answer=attribute_answer, superlative=superlative,
    stt_prompt="The CPU. " + ", ".join(s["name"] for s in DATA["systems"]) + ". " + ", ".join(b["name"] for b in DATA["bodies"]) + ". ALU, L1, L2, L3.",
    not_sure="I'm not sure about that. I can tell you about the parts of the CPU and how they work together.",
    greeting="Hi, I'm Gamma. Ask me about any part of the CPU, or say run an instruction.",
    help_say=[f"I can show the CPU one layer at a time: {_layer_names}.",
              "Try: what does the ALU do, show the cache, run an instruction, show a cache miss, or show multicore."],
    reset_say="Here is the whole CPU.",
    time_controls=False,
    reset_phrases=("whole cpu", "whole processor", "whole chip"),
    help_phrases=("what parts", "list the parts", "what layers", "which layers"),
    filler=frozenset("cpu processor chip part parts layer layers".split()),
    rules=rules,
    actions={"layer": _layer, "isolate": _isolate, "animate": _animate, "tempo": _tempo, "build": cpu_build.valid_action},
    intent_hints=('{"action":"animate","id":"<' + "|".join(ANIMATIONS) + '>","on":true|false}', '{"action":"tempo","direction":"up|down"}',
                  '{"action":"isolate","id":"<' + "|".join(SYSTEMS) + '>"}', '{"action":"layer","id":"<' + "|".join(SYSTEMS) + '>","visible":true|false}'),
)
