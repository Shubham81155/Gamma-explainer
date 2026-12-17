"""Human-body topic: wording, part lookups, superlatives and the layer / isolate commands, all from human-body.json."""
import json
import re
from pathlib import Path

from .base import Topic, has

DATA_PATH = Path(__file__).resolve().parent.parent.parent / "solar-system" / "src" / "data" / "human-body.json"
DATA = json.loads(DATA_PATH.read_text(encoding="utf-8"))
BODIES = {b["id"]: b for b in DATA["bodies"]}
SYSTEMS = {s["id"]: s for s in DATA["systems"]}
JOINTS = {j["id"]: j for j in DATA["joints"]}


def _norm(t):
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s']", " ", t.lower())).strip()


def _lc(s):
    return s[:1].lower() + s[1:]


def _named(b):
    return b["name"].lower()


# ---------------- attribute questions about one part ----------------
ATTRS = [
    ("system", ("what system", "which system", "what systems", "which systems", "part of which", "belong to", "what body system", "which body system")),
    ("where", ("where is", "where are", "where's", "where can i find", "where do i find", "where in the body")),
    ("size", ("how big", "how large", "how long", "how tall", "how wide", "how small", "what size")),
    ("function", ("what does", "what do the", "what is the job", "what is the function", "function of", "job of", "what's the job", "what is the purpose", "what's it for")),
]


def attribute_answer(kind, b):
    n = _named(b)
    if kind == "where":
        return f"Location of the {n}: {_lc(b['stats']['Location'])}."
    if kind == "size":
        return f"Size of the {n}: {_lc(b['stats']['Size'])}."
    if kind == "function":
        return b["summary"]
    if kind == "system":
        names = [SYSTEMS[s]["name"].lower() for s in b["systems"]]
        return f"The {n} is part of the {' and the '.join(names)}."
    return None


# ---------------- superlatives (curated, and checked against sizeCm in the tests) ----------------
SUPERLATIVES = [
    (("longest bone", "largest bone", "biggest bone"), "femur", "The longest bone in the body is the femur, the thigh bone, about 45 centimetres long."),
    (("smallest bone", "tiniest bone", "shortest bone"), "ear-ossicles", "The smallest bone in the body is the stapes, one of the three tiny ear bones."),
    (("largest internal organ", "biggest internal organ"), "liver", "The liver is the largest internal organ."),
    (("largest organ", "biggest organ"), "skin", "The skin is the body's largest organ."),
    (("largest muscle", "biggest muscle"), "gluteus-maximus", "The gluteus maximus, in the buttock, is the largest muscle in the body."),
    (("longest muscle",), "sartorius", "The sartorius, a thin strap muscle across the thigh, is the longest muscle in the body."),
    (("longest nerve", "largest nerve", "biggest nerve", "thickest nerve"), "sciatic-nerve", "The sciatic nerve is the longest and thickest nerve in the body."),
    (("longest vein",), "great-saphenous-vein", "The great saphenous vein, in the leg, is the longest vein in the body."),
    (("largest vein", "biggest vein"), "inferior-vena-cava", "The inferior vena cava is the largest vein in the body."),
    (("largest artery", "biggest artery"), "aorta", "The aorta is the largest artery in the body."),
    (("largest joint", "biggest joint"), "knee-joint", "The knee is the largest joint in the body."),
    (("most mobile joint", "most flexible joint"), "shoulder-joint", "The shoulder is the most mobile joint in the body."),
]


def superlative(t):
    """'longest bone' also matches 'which bone is the longest': every word of a phrase must appear, in any order."""
    for phrases, bid, sentence in SUPERLATIVES:
        if any(all(has(t, w) for w in p.split()) for p in phrases):
            return BODIES[bid], sentence
    return None


# ---------------- systems: layer / isolate commands ----------------
def _forms(s):
    name = _norm(s["name"])
    return {name, name.replace(" system", ""), s["id"]} | {_norm(a) for a in s.get("aliases", [])}


SYSTEM_FORMS = sorted(((f, sid) for sid, s in SYSTEMS.items() for f in _forms(s) if f), key=lambda c: -len(c[0]))
HIDE = ("hide", "remove", "turn off", "switch off", "take away", "get rid of")
ON = ("turn on", "switch on", "add", "bring back", "put back", "include")
SHOW = ("show", "show me", "display", "isolate", "only", "just", "highlight", "focus on", "view", "switch to")
EXPLAIN = ("tell me about", "explain", "describe", "what is", "what's", "what are", "teach me about", "learn about")
ALL_LAYERS = ("all the systems", "all systems", "every system", "all the layers", "all layers", "every layer")


# ---------------- animations: start / stop / tempo / bend a joint ----------------
ANIMATIONS = {
    "heartbeat": ("heartbeat", "heart beat", "heart beating", "heart pumping"),
    "breathing": ("breathing", "breathe", "breath", "inhale"),
    "blood-flow": ("blood flow", "blood flowing", "blood circulation", "circulate"),
    "nerve-signals": ("nerve signals", "nerve signal", "nerve impulses", "signals"),
    "joints": ("joints moving", "move the joints", "joint movement", "joint animation"),
    "living-body": ("living body", "body alive", "bring the body to life", "bring it to life", "come alive"),
    "walk": ("walking", "walk"),
    "wave": ("waving", "wave hello", "wave"),
}
ANIM_NAMES = {"heartbeat": "heartbeat", "breathing": "breathing", "blood-flow": "blood flow", "nerve-signals": "nerve signals", "joints": "joint movement", "living-body": "living body", "walk": "walking", "wave": "waving"}
LEAD = r"^(?:(?:please|ok|okay|now|can you|could you|would you|i want to|i would like to|let's|lets) )*"   # polite lead-ins before a command
START = ("start", "show me", "show", "play", "begin", "animate", "make", "turn on", "let me see", "watch", "see", "i want to see")
STOP = ("stop", "pause", "freeze", "halt")
STOP_ALL_REST = {"", "all", "everything", "it", "moving", "all of it", "the animation", "the animations", "animation", "animations", "please"}
OFF = ("turn off", "switch off", "hide", "stop")
JOINT_VERBS = ("bend", "flex", "move", "raise", "lift", "swing")
JOINT_WORDS = {"shoulder": "shoulder-joint", "arm": "shoulder-joint", "elbow": "elbow-joint", "wrist": "wrist-joint", "hip": "hip-joint", "leg": "hip-joint",
               "knee": "knee-joint", "ankle": "ankle-joint", "neck": "neck-joint", "spine": "spine-joint", "jaw": "jaw-joint"}
JOINT_PHRASES = (("turn the head", "neck-joint"), ("turn my head", "neck-joint"), ("shake the head", "neck-joint"), ("shake my head", "neck-joint"),
                 ("open the mouth", "jaw-joint"), ("open the jaw", "jaw-joint"))
TEMPO_UP = ("faster", "speed up", "speed it up", "quicker", "go faster", "make it faster", "a bit faster")
TEMPO_DOWN = ("slower", "slow down", "slow it down", "go slower", "make it slower", "a bit slower")


def _word(t, phrase):
    return re.search(r"\b" + re.escape(phrase) + r"\b", t) is not None


def _animation_in(t):
    for aid, aliases in ANIMATIONS.items():
        if any(_word(t, a) for a in aliases):
            return aid
    return None


def _side(t):
    left, right = _word(t, "left"), _word(t, "right")
    return "left" if left and not right else "right" if right and not left else "both"


STRICT_ANIMATIONS = ("living-body", "walk", "wave")   # everyday words: only the exact command shapes count, never a longer sentence that happens to contain them
_FILLER = r"(?:(?:me|the|a|my|it|body|this|that) )*"


def _strict_command(c, aid):
    aliases = sorted({_norm(a) for a in ANIMATIONS[aid]}, key=len, reverse=True)
    alt = "|".join(re.escape(a) for a in aliases)
    start = "|".join(re.escape(v) for v in sorted(START, key=len, reverse=True))
    if re.fullmatch(rf"(?:the )?(?:{alt})", c) or re.fullmatch(rf"(?:{start}) {_FILLER}(?:{alt})(?: now| again)?", c):
        return True
    if aid == "walk":
        return re.fullmatch(r"walk(?: around| in place| on the spot| for me)?", c) is not None
    if aid == "wave":
        return re.fullmatch(r"wave(?: (?:hello|goodbye|bye|hi))?|wave (?:the|your|my) (?:(?:right|left) )?(?:arm|hand)", c) is not None
    return False


def _command(t):
    """The sentence after polite lead-ins ('please', 'can you', ...). Commands must START the sentence, so questions such as
    'why does my heart beat faster' or 'when does breathing stop' are never mistaken for them."""
    return re.sub(r" please$", "", re.sub(LEAD, "", t))


def _starts(c, verbs):
    for v in sorted(verbs, key=len, reverse=True):
        if c == v or c.startswith(v + " "):
            return v
    return None


def animation_rules(t):
    """Start/stop an animation, change its tempo, or bend a joint. Returns None or (actions, say, matched).
    Only imperative sentences count; anything shaped like a question falls through to the ordinary answers."""
    c = _command(t)
    if c in ("enough", "that is enough", "thats enough", "that's enough", "enough please"):
        return [("animate", {"id": "all", "on": False})], ["Everything stopped."], "animate-stop"
    word = _starts(c, STOP)
    if word:
        rest = c[len(word):].strip()
        aid = _animation_in(rest) or ("joints" if _word(rest, "joints") else None)
        if aid:
            return [("animate", {"id": aid, "on": False})], [f"Stopping the {ANIM_NAMES[aid]}."], "animate-stop"
        if rest in STOP_ALL_REST:
            return [("animate", {"id": "all", "on": False})], ["Everything stopped."], "animate-stop"
    word = _starts(c, ("turn off", "switch off", "hide"))
    if word:
        aid = _animation_in(c[len(word):].strip())
        if aid:
            return [("animate", {"id": aid, "on": False})], [f"Stopping the {ANIM_NAMES[aid]}."], "animate-stop"
    if c in TEMPO_UP:
        return [("tempo", {"direction": "up"})], ["Faster."], "tempo"
    if c in TEMPO_DOWN:
        return [("tempo", {"direction": "down"})], ["Slower."], "tempo"
    aid = _animation_in(c)
    if aid in STRICT_ANIMATIONS:
        command = _strict_command(c, aid)
    else:
        command = aid and (_starts(c, START) or c in {_norm(a) for a in ANIMATIONS[aid]} or c in {"the " + a for a in ANIMATIONS[aid]})
    if aid and command:
        return [("animate", {"id": aid, "on": True})], [f"Showing the {ANIM_NAMES[aid]}."], "animate"
    for phrase, jid in JOINT_PHRASES:
        if c == phrase or c.startswith(phrase + " "):
            side = _side(c) if jid == "neck-joint" else "both"
            say = ("Turning the head" + ("" if side == "both" else f" to the {side}") + ".") if jid == "neck-joint" else "Opening the jaw."
            return [("joint", {"id": jid, "side": side})], [say], "joint"
    verb = _starts(c, JOINT_VERBS)
    if verb:
        rest = c[len(verb):]
        word = next((w for w in JOINT_WORDS if _word(rest, w)), None)
        if not word and verb in ("bend", "flex") and _word(rest, "back"):
            word = "spine"                       # 'bend the back' but not 'move back'
        if word:
            side = _side(rest)
            say = f"Bending the {'' if side == 'both' else side + ' '}{word}."
            return [("joint", {"id": JOINT_WORDS[word], "side": side})], [say], "joint"
    return None


def rules(t, topic, mentioned, form):
    """Commands about animations, then whole systems. Returns None, or (actions, say, matched)."""
    anim = animation_rules(t)
    if anim:
        return anim
    if has(t, *ALL_LAYERS) and (has(t, *SHOW, *ON) or t in ALL_LAYERS):
        return [("layer", {"id": sid, "visible": True}) for sid in SYSTEMS], ["Showing every system."], "layers-all"
    found = next(((sid, f) for f, sid in SYSTEM_FORMS if re.search(r"\b" + re.escape(f) + r"\b", t)), None)
    if not found:
        return None
    sid, sform = found
    if mentioned and not (form == sform or (form in sform and sform not in form)):
        return None                       # a sentence that names a part is about that part ("the muscles attached to the femur",
                                          # "the liver in digestion"), and "salivary glands" beats the "glands" alias; the part rules answer
    s = SYSTEMS[sid]
    name = s["name"].lower()
    if has(t, *HIDE):
        return [("layer", {"id": sid, "visible": False})], [f"Hiding the {name}."], "layer"
    if has(t, *ON):
        return [("layer", {"id": sid, "visible": True})], [f"Showing the {name} layer."], "layer"
    if has(t, *EXPLAIN):
        if mentioned and form == sform:   # "tell me about the skin": the part, not the layer
            return None
        return [("isolate", {"id": sid})], [s["summary"]] + list(s["facts"]), "system"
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


def _joint(args):
    jid, side = args.get("id"), args.get("side", "both")
    return {"id": jid, "side": side} if isinstance(jid, str) and jid in JOINTS and side in ("left", "right", "both") else None


def _tempo(args):
    d = args.get("direction")
    return {"direction": d} if d in ("up", "down") else None


def _layer(args):
    sid, vis = args.get("id"), args.get("visible")
    return {"id": sid, "visible": vis} if isinstance(sid, str) and sid in SYSTEMS and isinstance(vis, bool) else None


def _isolate(args):
    sid = args.get("id")
    return {"id": sid} if isinstance(sid, str) and sid in SYSTEMS else None


_system_names = ", ".join(s["name"].replace(" system", "").lower() for s in DATA["systems"])
_sample = ", ".join(BODIES[i]["name"].lower() for i in ("heart", "liver", "right-lung", "kidneys", "cerebrum", "femur", "pancreas"))

TOPIC = Topic(
    id="human-body", title=DATA["title"], data=DATA, bodies=BODIES, noun="body part",
    attrs=ATTRS, attribute_answer=attribute_answer, superlative=superlative,
    stt_prompt="Human body. " + ", ".join(s["name"] for s in DATA["systems"]) + ". " + ", ".join(b["name"] for b in DATA["bodies"][:60]) + ".",
    not_sure="I'm not sure about that. I can tell you about the body systems and the parts in them.",
    greeting="Hi, I'm Gamma. Ask me about any part of the body, or say show the nervous system.",
    help_say=[f"I can show the whole body one system at a time: {_system_names}.",
              f"Try: show the nervous system, where is the liver, what system is the pancreas in, or tell me about the {BODIES['heart']['name'].lower()}."],
    reset_say="Here is the whole body.",
    time_controls=False,
    reset_phrases=("whole body", "full body", "entire body"),
    help_phrases=("what systems", "which systems can", "list the systems", "what body parts", "what parts"),
    filler=frozenset("body part parts human system systems layer layers".split()),
    rules=rules,
    actions={"layer": _layer, "isolate": _isolate, "animate": _animate, "joint": _joint, "tempo": _tempo},
    intent_hints=('{"action":"animate","id":"<' + "|".join(ANIMATIONS) + '>","on":true|false}', '{"action":"joint","id":"<' + "|".join(JOINTS) + '>","side":"left|right|both"}',
                  '{"action":"tempo","direction":"up|down"}', '{"action":"isolate","id":"<' + "|".join(SYSTEMS) + '>"}', '{"action":"layer","id":"<' + "|".join(SYSTEMS) + '>","visible":true|false}'),
)
