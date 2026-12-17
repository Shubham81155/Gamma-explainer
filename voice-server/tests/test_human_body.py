"""Human-body voice rules: layers, isolate, part lookups, superlatives, and phrase collisions. No models needed.
Run from voice-server:  .venv\\Scripts\\python.exe -I tests/test_human_body.py"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
import lesson  # noqa: E402
import topics  # noqa: E402
from topics import human_body  # noqa: E402

BODY = human_body.TOPIC
SOLAR = topics.get(None)
SYSTEM_IDS = [s["id"] for s in BODY.data["systems"]]


def ask(text, selected=None):
    return lesson.interpret(text, selected, BODY)


def acts(r):
    return [(a["name"], tuple(sorted(a["args"].items()))) for a in r.actions if a]


def first(r):
    a = r.actions[0] if r.actions else None
    return (a["name"], a["args"].get("id"), a["args"].get("visible")) if a else None


def says(r):
    return " ".join(r.say).lower()


checks = []
ok = lambda name, cond: checks.append((name, bool(cond)))

# ---- layers and isolate ----
for text, sid in [("show the circulatory system", "circulatory"), ("show me the skeleton", "skeletal"), ("only the muscles", "muscular"),
                  ("isolate the nervous system", "nervous"), ("show me the digestive system", "digestive"), ("just the lungs and airways", "respiratory"),
                  ("show the immune system", "lymphatic"), ("show me the hormones", "endocrine"), ("show the skin", "integumentary")]:
    r = ask(text)
    ok(f"{text!r} isolates {sid}", (r.matched, first(r)) == ("isolate", ("isolate", sid, None)) and len(r.say) == 2)
for text, sid, vis in [("hide the skin", "integumentary", False), ("turn on the nervous system", "nervous", True), ("turn off the muscles", "muscular", False),
                       ("remove the skeleton", "skeletal", False), ("add the circulatory system", "circulatory", True)]:
    r = ask(text)
    ok(f"{text!r} sets layer {sid} {vis}", (r.matched, first(r)) == ("layer", ("layer", sid, vis)))
r = ask("show all the systems")
ok("'show all the systems' turns every layer on", [a["args"]["id"] for a in r.actions] == SYSTEM_IDS and all(a["args"]["visible"] for a in r.actions))
ok("'show everything' resets the view", ask("show everything").matched == "reset")
ok("'show me the whole body' resets", ask("show me the whole body").matched == "reset")
ok("'go home' resets (the Home button, not the voice phrase, leaves the topic)", ask("go home").matched == "reset")
r = ask("tell me about the nervous system")
ok("explaining a system isolates it and speaks its facts", first(r) == ("isolate", "nervous", None) and len(r.say) >= 3)

# ---- parts ----
r = ask("where is the liver")
ok("'where is the liver' selects it and says where", first(r)[:2] == ("select", "liver") and "upper right abdomen" in says(r))
ok("'where is the knee' finds the joint through its alias", first(ask("where is the knee"))[:2] == ("select", "knee-joint"))
r = ask("what system is the pancreas in")
ok("pancreas is in digestive and endocrine", "digestive" in says(r) and "endocrine" in says(r) and first(r)[:2] == ("select", "pancreas"))
r = ask("which systems is the thymus in")
ok("thymus is in lymphatic and endocrine", "lymphatic" in says(r) and "endocrine" in says(r))
ok("'what system is the skin in' names the integumentary system", "integumentary" in says(ask("what system is the skin in")))
ok("'what does the heart do' gives the heart summary", " ".join(ask("what does the heart do").say) == BODY.bodies["heart"]["summary"])
ok("'how big is the heart' gives the size", "12 cm" in says(ask("how big is the heart")))
for text, bid in [("tell me about the femur", "femur"), ("show me the thigh bone", "femur"), ("heart", "heart"), ("show the heart", "heart"),
                  ("tell me about the skin", "skin"), ("show me the salivary glands", "salivary-glands"), ("show me the right lung", "right-lung")]:
    r = ask(text)
    ok(f"{text!r} selects {bid}", first(r) and first(r)[:2] == ("select", bid))

# ---- superlatives ----
for text, bid in [("which bone is the longest", "femur"), ("what is the longest bone", "femur"), ("what is the smallest bone", "ear-ossicles"),
                  ("what is the largest organ", "skin"), ("what is the largest internal organ", "liver"), ("which is the biggest muscle", "gluteus-maximus"),
                  ("what is the longest muscle", "sartorius"), ("what is the longest nerve", "sciatic-nerve"), ("what is the largest joint", "knee-joint"),
                  ("what is the largest artery", "aorta")]:
    r = ask(text)
    ok(f"{text!r} -> {bid}", (r.matched, first(r) and first(r)[:2]) == ("superlative", ("select", bid)))
bones = [b for b in BODY.data["bodies"] if b["type"] == "Bone"]
ok("curated bone superlatives agree with sizeCm", max(bones, key=lambda b: b["sizeCm"])["id"] == "femur" and min(bones, key=lambda b: b["sizeCm"])["id"] == "ear-ossicles")

# ---- collisions ----
ok("'show me the solar system' inside the body opens the topic", (ask("show me the solar system").matched, first(ask("show me the solar system"))[:2]) == ("open-topic", ("topic", "solar-system")))
ok("'is the hearth warm' is not the heart", ask("is the hearth warm").matched == "llm")
ok("a plain question goes to the language model", ask("tell me a joke").matched == "llm")
ok("a bare 'bone' selects nothing", not first(ask("show me a bone")) or first(ask("show me a bone"))[0] != "select")
ok("'tell me about bones' explains the skeletal system", first(ask("tell me about bones")) == ("isolate", "skeletal", None))
ok("'reset' resets", ask("reset").matched == "reset")
ok("'pause' does nothing here (no time controls)", not any(a and a["name"] == "pause" for a in ask("pause").actions))

# ---- a question about one part that also mentions a system must answer about the part (final review) ----
for text, bid in [("tell me about the heart muscles", "heart"), ("what are the muscles attached to the femur", "femur"),
                  ("what is the role of the liver in digestion", "liver"), ("what does the pancreas add to digestion", "pancreas"),
                  ("what are hormones made by the thyroid", "thyroid")]:
    r = ask(text, "liver")
    names = [a["name"] for a in r.actions]
    ok(f"{text!r} never toggles a layer or isolates a system", not {"layer", "isolate"} & set(names))
    ok(f"{text!r} does not hide the part it asks about", not any(a["name"] == "isolate" for a in r.actions))

# ---- validation ----
v = lambda name, args: lesson.validate_action(name, args, BODY)
ok("layer with an unknown system is rejected", v("layer", {"id": "nope", "visible": True}) is None)
ok("layer with a non-bool visible is rejected", v("layer", {"id": "nervous", "visible": "yes"}) is None)
ok("layer with a valid system is accepted", v("layer", {"id": "nervous", "visible": False}) == {"name": "layer", "args": {"id": "nervous", "visible": False}})
ok("isolate with a non-string id is rejected", v("isolate", {"id": ["nervous"]}) is None and v("isolate", {}) is None)
ok("isolate with a valid system is accepted", v("isolate", {"id": "digestive"}) == {"name": "isolate", "args": {"id": "digestive"}})
ok("speed is rejected for the body", v("speed", {"direction": "up"}) is None)
ok("layer and isolate are rejected for the solar system", lesson.validate_action("layer", {"id": "nervous", "visible": True}, SOLAR) is None
   and lesson.validate_action("isolate", {"id": "nervous"}, SOLAR) is None)
ok("select validates against the body's parts", v("select", {"id": "liver"}) and not v("select", {"id": "mars"}))

# ---- data and wording ----
solar_ids = {b["id"] for b in json.load(open(os.path.join(HERE, "..", "..", "solar-system", "src", "data", "solar-system.json"), encoding="utf-8"))["bodies"]} | {"moon"}
ok("body ids are unique across topics", not (set(BODY.bodies) & solar_ids))
ok("the greeting and help text name systems", "system" in BODY.greeting.lower() and any("nervous" in h.lower() for h in BODY.help_say))
ok("the intent prompt offers layer and isolate to the language model", "isolate" in lesson.intent_system_prompt(BODY) and "isolate" not in lesson.intent_system_prompt(SOLAR))

bad = [n for n, good in checks if not good]
if bad:
    print("FAIL:")
    for n in bad:
        print("  " + n)
    sys.exit(1)
print(f"OK: {len(checks)} checks")
