"""Scripted lesson logic: turns a transcript into actions + spoken text WITHOUT calling an LLM when it can.

Rules handle: commands (select / speed / pause / play / reset), attribute questions (moons, year, day,
distance, size, tilt), "tell me about <body>", and fact lookup. Anything else returns need_llm=True.
All spoken facts come from the lesson JSON, so a small model never improvises teaching content.
"""
import json
import re
from dataclasses import dataclass, field
from pathlib import Path

LESSON_PATH = Path(__file__).resolve().parent.parent / "solar-system" / "src" / "data" / "solar-system.json"
LESSON = json.loads(LESSON_PATH.read_text(encoding="utf-8"))
BODIES = {b["id"]: b for b in LESSON["bodies"]}

# Whitelisted actions the server may send to the browser, with argument validation.
ACTIONS = {"select", "speed", "pause", "play", "reset"}


def validate_action(name, args):
    if name not in ACTIONS:
        return None
    args = args or {}
    if name == "select":
        return {"name": name, "args": {"id": args.get("id")}} if args.get("id") in BODIES else None
    if name == "speed":
        d = args.get("direction")
        return {"name": name, "args": {"direction": d}} if d in ("up", "down") else None
    return {"name": name, "args": {}}


@dataclass
class Reply:
    actions: list = field(default_factory=list)
    say: list = field(default_factory=list)   # sentences to speak
    need_llm: bool = False
    matched: str = ""                         # which rule matched (for logs)
    more: bool = False                        # "tell me more": server picks passages not yet spoken
    body: str = ""                            # body the request is about (may be empty)
    weak: bool = False                        # canned answer: prefer knowledge-base retrieval if it is confident


def _norm(t):
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s']", " ", t.lower())).strip()


def _has(t, *phrases):
    return any(re.search(r"\b" + re.escape(p) + r"\b", t) for p in phrases)


def _planet_in(t):
    for bid, b in BODIES.items():
        if re.search(r"\b" + bid + r"\b", t):
            return bid
    return None


def _years_or_days(days):
    return f"{round(days / 365.25, 1):g} Earth years" if days >= 700 else f"{days:g} days"


def _day_len(hours):
    h = abs(hours)
    s = f"{round(h / 24, 1):g} Earth days" if h >= 48 else f"{h:g} hours"
    return s + (" and it spins backwards" if hours < 0 else "")


def attribute_answer(kind, b):
    n = b["name"]
    if kind == "moons":
        if b["id"] == "sun":
            return f"The Sun has planets orbiting it, not moons."
        c = b["moons"]
        if c == 0:
            return f"{n} has no moons."
        if c == 1:
            return f"{n} has one moon."
        extra = " The count keeps changing as new moons are confirmed." if c > 50 else ""
        return f"{n} has about {c} known moons.{extra}"
    if kind == "orbit":
        if b["id"] == "sun":
            return "The Sun does not orbit anything in this model. The planets orbit it."
        return f"One year on {n} is {_years_or_days(b['orbitDays'])}."
    if kind == "day":
        return f"One day on {n} lasts {_day_len(b['rotationHours'])}."
    if kind == "distance":
        if b["id"] == "sun":
            return "The Sun is at the centre of the Solar System."
        au = b["distanceAU"]
        return f"{n} is {au:g} astronomical units from the Sun. One unit is the Earth to Sun distance."
    if kind == "size":
        return f"{n} has a radius of {b['radiusKm']:,} kilometres."
    if kind == "tilt":
        return f"{n}'s axis is tilted {b['tiltDeg']:g} degrees."
    return None


ATTRS = [
    ("moons", ("how many moons", "how many moon", "number of moons", "satellites", "any moons", "have a moon", "have moons", "has moons", "its moons")),
    ("orbit", ("year", "orbit", "go around the sun", "revolve", "revolution")),
    ("day", ("day", "rotate", "rotation", "spin", "spins")),
    ("distance", ("how far", "distance", "far from the sun")),
    ("size", ("how big", "size", "radius", "diameter", "large", "bigger")),
    ("tilt", ("tilt", "tilted", "axis")),
]

STOP = set("the a an of is are to in on and it its what which who how why does do did about me tell can you please this that "
           "planet there with for as at be by from".split())


def _fact_lookup(t, b):
    """Pick the fact sentence sharing the most content words with the question (prefix match: hot ~ hotter)."""
    words = {w for w in t.split() if w not in STOP and len(w) > 2}
    best, score = None, 0
    for f in [b["summary"]] + b["facts"]:
        fw = set(_norm(f).split())
        s = sum(1 for w in words if any(x == w or (len(w) >= 3 and (x.startswith(w) or w.startswith(x)) and len(x) >= 3) for x in fw))
        if s > score:
            best, score = f, s
    return best, score


PLANETS = [b for b in LESSON["bodies"] if b["id"] != "sun"]


def _superlative(t):
    """Answer 'which planet has the shortest day / biggest / most moons ...' straight from the data."""
    def pick(key, fn, ans):
        b = fn(PLANETS, key=key)
        return b, ans(b)
    if _has(t, "shortest day", "fastest spin", "spins fastest", "rotates fastest"):
        b = min(PLANETS, key=lambda x: abs(x["rotationHours"])); return b, f"{b['name']} has the shortest day, about {abs(b['rotationHours']):g} hours."
    if _has(t, "longest day", "slowest spin", "spins slowest"):
        b = max(PLANETS, key=lambda x: abs(x["rotationHours"])); return b, f"{b['name']} has the longest day, about {round(abs(b['rotationHours'])/24, 1):g} Earth days."
    if _has(t, "shortest year", "fastest orbit", "orbits fastest"):
        b = min(PLANETS, key=lambda x: x["orbitDays"]); return b, f"{b['name']} has the shortest year, just {b['orbitDays']:g} days."
    if _has(t, "longest year", "slowest orbit"):
        b = max(PLANETS, key=lambda x: x["orbitDays"]); return b, f"{b['name']} has the longest year, about {round(b['orbitDays']/365.25, 1):g} Earth years."
    if _has(t, "biggest", "largest", "bigger than all"):
        b = max(PLANETS, key=lambda x: x["radiusKm"]); return b, f"{b['name']} is the largest planet, with a radius of {b['radiusKm']:,} kilometres."
    if _has(t, "smallest"):
        b = min(PLANETS, key=lambda x: x["radiusKm"]); return b, f"{b['name']} is the smallest planet, with a radius of {b['radiusKm']:,} kilometres."
    if _has(t, "farthest", "furthest"):
        b = max(PLANETS, key=lambda x: x["distanceAU"]); return b, f"{b['name']} is the farthest planet, {b['distanceAU']:g} astronomical units from the Sun."
    if _has(t, "closest", "nearest"):
        b = min(PLANETS, key=lambda x: x["distanceAU"]); return b, f"{b['name']} is the closest planet to the Sun, {b['distanceAU']:g} astronomical units away."
    if _has(t, "most moons", "more moons than"):
        b = max(PLANETS, key=lambda x: x["moons"]); return b, f"{b['name']} has the most known moons, about {b['moons']}."
    if _has(t, "hottest"):
        b = BODIES["venus"]; return b, "Venus is the hottest planet, with a surface temperature of about 465 degrees Celsius."
    return None


FILLER = set("planet planets solar system star world explain describe teach more show details detail information info lesson "
             "please tell give want like know see look learn".split())


def _remainder(t):
    """Content words left after removing filler, command words and body names (empty => a plain 'tell me about X')."""
    names = set(BODIES) | {b["name"].lower() for b in BODIES.values()}
    return {w for w in t.split() if w not in STOP and w not in FILLER and w not in names and len(w) > 2}


def _split_sentences(text):
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+(?=[A-Z\"'(\u201c])", text) if s.strip()]


def interpret(text, selected=None):
    t = _norm(text)
    if not t:
        return Reply(matched="empty")

    target = _planet_in(t) or (selected if selected in BODIES else None)
    mentioned = _planet_in(t)

    # --- playback / speed commands ---
    if t in ("stop", "wait", "stop it") or _has(t, "pause", "freeze", "hold on") or (_has(t, "stop") and _has(t, "orbit", "orbits", "moving", "time", "simulation")):
        return Reply([validate_action("pause", {})], ["Paused."], matched="pause")
    if _has(t, "resume", "play", "unpause", "continue", "start again", "keep going"):
        return Reply([validate_action("play", {})], ["Playing."], matched="play")
    if _has(t, "faster", "speed up", "quicker", "hurry"):
        return Reply([validate_action("speed", {"direction": "up"})], ["Faster."], matched="speed-up")
    if _has(t, "slower", "slow down", "slow it"):
        return Reply([validate_action("speed", {"direction": "down"})], ["Slower."], matched="speed-down")
    if _has(t, "reset", "go back", "overview", "zoom out", "show everything", "whole solar system", "go home", "start over"):
        return Reply([validate_action("reset", {})], ["Here is the whole Solar System."], matched="reset")

    # --- "tell me more": new information, never a replay of the canned overview ---
    if _has(t, "tell me more", "more about", "more on", "anything else", "something else", "what else", "go on",
            "elaborate", "more facts", "more information", "more details", "something more", "another fact", "something new"):
        acts = [validate_action("select", {"id": mentioned})] if mentioned else []
        return Reply(acts, more=True, body=target or "", matched="more")

    # --- greetings / meta ---
    if t in ("hi", "hello", "hey", "hello aether", "hi aether", "hey aether") or t.startswith(("hello ", "hi there", "hey there")):
        return Reply(say=["Hi, I'm Aether. Ask me about any planet, or tell me to show you one."], matched="greeting")
    if _has(t, "what can you do", "help", "what planets", "list the planets", "which planets"):
        names = ", ".join(b["name"] for b in LESSON["bodies"] if b["id"] != "sun")
        return Reply(say=[f"I can show you the Sun and these planets: {names}.",
                          "Try: show me Saturn, how many moons does Jupiter have, or tell me about Mars."], matched="help")

    # --- superlatives: which planet has the ... ---
    sup = _superlative(t)
    if sup:
        b, ans = sup
        return Reply([validate_action("select", {"id": b["id"]})], _split_sentences(ans), matched="superlative")

    # --- "why ..." questions: prefer a strongly matching lesson fact over a generic attribute ---
    if target and _has(t, "why", "because", "reason"):
        f, score = _fact_lookup(t, BODIES[target])
        if f and score >= 2:
            acts = [validate_action("select", {"id": target})] if mentioned else []
            return Reply(acts, _split_sentences(f), matched="why-fact", weak=True)

    # --- explain a body ---
    explain = _has(t, "tell me about", "tell me more", "explain", "describe", "what is", "what's", "about", "more about", "teach me")
    # --- attribute question ---
    for kind, keys in ATTRS:
        if _has(t, *keys):
            if not target:
                return Reply(say=["Which planet do you mean? Click one or say its name."], matched="need-target")
            acts = [validate_action("select", {"id": target})] if mentioned else []
            return Reply(acts, _split_sentences(attribute_answer(kind, BODIES[target])), matched=f"attr:{kind}")

    # --- show / go to a planet ---
    if mentioned and _has(t, "show", "go to", "take me", "focus", "open", "select", "zoom", "look at", "visit", "fly"):
        b = BODIES[mentioned]
        say = [f"Here is {b['name']}."]
        if explain:
            say = _split_sentences(b["summary"]) + b["facts"]
        return Reply([validate_action("select", {"id": mentioned})], say, matched="select")

    rem = _remainder(t)
    if target and explain and not rem:
        b = BODIES[target]
        acts = [validate_action("select", {"id": target})] if mentioned else []
        return Reply(acts, _split_sentences(b["summary"]) + b["facts"], matched="explain")

    if mentioned and not rem:  # just a planet name
        b = BODIES[mentioned]
        return Reply([validate_action("select", {"id": mentioned})], _split_sentences(b["summary"]), matched="name-only")

    # --- fact lookup on the selected body ---
    if target:
        f, score = _fact_lookup(t, BODIES[target])
        if f:
            return Reply(say=_split_sentences(f), matched="fact-lookup", weak=True)

    return Reply(need_llm=True, matched="llm")
