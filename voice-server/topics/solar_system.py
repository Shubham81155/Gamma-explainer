"""Solar-system topic: planet attribute answers, superlatives and wording, all from solar-system.json."""
import json
from pathlib import Path

from .base import Topic, has

DATA_PATH = Path(__file__).resolve().parent.parent.parent / "solar-system" / "src" / "data" / "solar-system.json"
DATA = json.loads(DATA_PATH.read_text(encoding="utf-8"))
BODIES = {b["id"]: b for b in DATA["bodies"]}
PLANETS = [b for b in DATA["bodies"] if b["id"] != "sun"]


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


def superlative(t):
    """Answer 'which planet has the shortest day / biggest / most moons ...' straight from the data."""
    if has(t, "shortest day", "fastest spin", "spins fastest", "rotates fastest"):
        b = min(PLANETS, key=lambda x: abs(x["rotationHours"])); return b, f"{b['name']} has the shortest day, about {abs(b['rotationHours']):g} hours."
    if has(t, "longest day", "slowest spin", "spins slowest"):
        b = max(PLANETS, key=lambda x: abs(x["rotationHours"])); return b, f"{b['name']} has the longest day, about {round(abs(b['rotationHours'])/24, 1):g} Earth days."
    if has(t, "shortest year", "fastest orbit", "orbits fastest"):
        b = min(PLANETS, key=lambda x: x["orbitDays"]); return b, f"{b['name']} has the shortest year, just {b['orbitDays']:g} days."
    if has(t, "longest year", "slowest orbit"):
        b = max(PLANETS, key=lambda x: x["orbitDays"]); return b, f"{b['name']} has the longest year, about {round(b['orbitDays']/365.25, 1):g} Earth years."
    if has(t, "biggest", "largest", "bigger than all"):
        b = max(PLANETS, key=lambda x: x["radiusKm"]); return b, f"{b['name']} is the largest planet, with a radius of {b['radiusKm']:,} kilometres."
    if has(t, "smallest"):
        b = min(PLANETS, key=lambda x: x["radiusKm"]); return b, f"{b['name']} is the smallest planet, with a radius of {b['radiusKm']:,} kilometres."
    if has(t, "farthest", "furthest"):
        b = max(PLANETS, key=lambda x: x["distanceAU"]); return b, f"{b['name']} is the farthest planet, {b['distanceAU']:g} astronomical units from the Sun."
    if has(t, "closest", "nearest"):
        b = min(PLANETS, key=lambda x: x["distanceAU"]); return b, f"{b['name']} is the closest planet to the Sun, {b['distanceAU']:g} astronomical units away."
    if has(t, "most moons", "more moons than"):
        b = max(PLANETS, key=lambda x: x["moons"]); return b, f"{b['name']} has the most known moons, about {b['moons']}."
    if has(t, "hottest"):
        b = BODIES["venus"]; return b, "Venus is the hottest planet, with a surface temperature of about 465 degrees Celsius."
    return None


_names = ", ".join(b["name"] for b in PLANETS)

TOPIC = Topic(
    id="solar-system", title=DATA["title"], data=DATA, bodies=BODIES, noun="planet",
    attrs=ATTRS, attribute_answer=attribute_answer, superlative=superlative,
    stt_prompt="Solar System. " + ", ".join(b["name"] for b in DATA["bodies"]) + ". Moon, orbit, rotation.",
    not_sure="I'm not sure about that. I can tell you about the Sun and the eight planets.",
    greeting="Hi, I'm Gamma. Ask me about any planet, or tell me to show you one.",
    help_say=[f"I can show you the Sun and these planets: {_names}.",
              "Try: show me Saturn, how many moons does Jupiter have, or tell me about Mars."],
    reset_say="Here is the whole Solar System.",
    time_controls=True,
    reset_phrases=("whole solar system",),
    help_phrases=("what planets", "list the planets", "which planets"),
    filler=frozenset("planet planets solar system star world".split()),
)
