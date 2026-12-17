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

# ---- animation commands ----
def act0(r):
    a = r.actions[0] if r.actions else None
    return (a["name"], tuple(sorted(a["args"].items()))) if a else None
for text, aid in [("start the heartbeat", "heartbeat"), ("make the heart beat", "heartbeat"), ("show the heartbeat", "heartbeat"), ("heartbeat", "heartbeat"),
                  ("show breathing", "breathing"), ("start breathing", "breathing"), ("make it breathe", "breathing"),
                  ("show blood flow", "blood-flow"), ("play the blood circulation", "blood-flow"),
                  ("show the nerve signals", "nerve-signals"), ("start nerve impulses", "nerve-signals"),
                  ("move the joints", "joints"), ("show joint movement", "joints")]:
    r = ask(text)
    ok(f"{text!r} starts {aid}", act0(r) == ("animate", (("id", aid), ("on", True))))
for text, aid in [("stop the heartbeat", "heartbeat"), ("stop breathing", "breathing"), ("stop the blood flow", "blood-flow")]:
    ok(f"{text!r} stops {aid}", act0(ask(text)) == ("animate", (("id", aid), ("on", False))))
for text in ("stop", "stop everything", "pause", "freeze", "enough", "stop all"):
    ok(f"{text!r} stops all animations", act0(ask(text)) == ("animate", (("id", "all"), ("on", False))))
ok("'faster' is tempo up", act0(ask("faster")) == ("tempo", (("direction", "up"),)) and act0(ask("speed up")) == ("tempo", (("direction", "up"),)))
ok("'slow down' is tempo down", act0(ask("slow down")) == ("tempo", (("direction", "down"),)) and act0(ask("slower")) == ("tempo", (("direction", "down"),)))
for text, jid, side in [("bend the right elbow", "elbow-joint", "right"), ("bend the knee", "knee-joint", "both"), ("flex the left wrist", "wrist-joint", "left"),
                        ("raise the left arm", "shoulder-joint", "left"), ("lift the right leg", "hip-joint", "right"), ("turn the head", "neck-joint", "both"), ("shake the head", "neck-joint", "both"),
                        ("turn the head left", "neck-joint", "left"), ("turn my head to the right", "neck-joint", "right"), ("open the mouth", "jaw-joint", "both"), ("bend the ankle", "ankle-joint", "both"),
                        ("move the left shoulder", "shoulder-joint", "left"), ("bend the back", "spine-joint", "both")]:
    ok(f"{text!r} bends {jid} {side}", act0(ask(text)) == ("joint", (("id", jid), ("side", side))))

ok("'nod' is not offered: the neck joint only turns, so it would not nod", not any(a and a["name"] == "joint" for a in ask("nod").actions))

# ---- collisions with the animation words (final focus 5) ----
ok("'show the respiratory system' is still the layer", act0(ask("show the respiratory system")) == ("isolate", (("id", "respiratory"),)))
ok("'show the circulation' is still the layer, 'show blood circulation' is the animation", act0(ask("show the circulation")) == ("isolate", (("id", "circulatory"),))
   and act0(ask("show blood circulation"))[0] == "animate")
ok("'show the heart' selects the heart, not the heartbeat", first(ask("show the heart"))[:2] == ("select", "heart"))
ok("'where is the heartbeat' does not start anything", not any(a["name"] == "animate" for a in ask("where is the heartbeat").actions))
ok("'tell me about breathing' explains instead of animating", not any(a["name"] == "animate" for a in ask("tell me about breathing").actions))
ok("'where is the knee' and 'show the knee' still select it", first(ask("where is the knee"))[:2] == ("select", "knee-joint") and first(ask("show the knee"))[:2] == ("select", "knee-joint"))
ok("'what is the elbow' does not bend it", not any(a["name"] == "joint" for a in ask("what is the elbow").actions))
ok("'go home' and 'reset' still reset", ask("go home").matched == "reset" and ask("reset").matched == "reset")
ok("the solar system keeps its own stop and speed", lesson.interpret("stop", None, SOLAR).matched == "pause" and lesson.interpret("faster", None, SOLAR).matched == "speed-up")
ok("body animation words do nothing in the solar system", not any(a and a["name"] in ("animate", "joint", "tempo") for a in lesson.interpret("bend the knee", None, SOLAR).actions)
   and not any(a and a["name"] in ("animate", "joint", "tempo") for a in lesson.interpret("start the heartbeat", None, SOLAR).actions))
FORBIDDEN = ("diagnos", "treat", "cure", "symptom", "disease", "medicine")
spoken = " ".join(says(ask(t)) for t in ("start the heartbeat", "show breathing", "show blood flow", "show the nerve signals", "move the joints", "stop", "faster", "bend the right elbow"))
ok("the animation answers use none of the forbidden words", not any(w in spoken for w in FORBIDDEN) and spoken.strip())

# ---- ordinary questions must be answered, not mistaken for animation commands (final review) ----
ANIM = ("animate", "joint", "tempo")
for text in ("which muscles move the arm", "what muscles lift the leg", "what muscles move the jaw", "what bones move when i bend my arm", "can you move back",
             "move back a bit", "what is a nod", "what muscles turn the head", "why does my heart beat faster when i run",
             "why do we breathe faster when we exercise", "does blood flow faster in arteries", "the heart beats faster during exercise right",
             "does the heart slow down when you sleep", "when does breathing stop", "where do nerve signals start", "where does blood flow begin",
             "is it big enough", "does the heart ever stop"):
    ok(f"question {text!r} is not an animation command", not any(a and a["name"] in ANIM for a in ask(text).actions))
for text, want in [("please stop", ("animate", (("id", "all"), ("on", False)))), ("ok stop", ("animate", (("id", "all"), ("on", False)))),
                   ("stop moving", ("animate", (("id", "all"), ("on", False)))), ("stop the joints", ("animate", (("id", "joints"), ("on", False)))),
                   ("turn off the heartbeat", ("animate", (("id", "heartbeat"), ("on", False)))), ("turn off breathing", ("animate", (("id", "breathing"), ("on", False)))),
                   ("hide the blood flow", ("animate", (("id", "blood-flow"), ("on", False)))), ("speed it up", ("tempo", (("direction", "up"),))),
                   ("slow it down", ("tempo", (("direction", "down"),))), ("make it faster", ("tempo", (("direction", "up"),))),
                   ("can you bend the knee", ("joint", (("id", "knee-joint"), ("side", "both")))), ("please show breathing", ("animate", (("id", "breathing"), ("on", True)))),
                   ("i want to see the heart beat", ("animate", (("id", "heartbeat"), ("on", True)))), ("that is enough", ("animate", (("id", "all"), ("on", False))))]:
    ok(f"{text!r} is the command", act0(ask(text)) == want)
ok("'hide the skin' is still the layer, not an animation stop", act0(ask("hide the skin")) == ("layer", (("id", "integumentary"), ("visible", False))))

# ---- round 2: living body, walk and wave ----
def on(i): return ("animate", (("id", i), ("on", True)))
def off(i): return ("animate", (("id", i), ("on", False)))
for text, want in [("start the living body", on("living-body")), ("bring the body to life", on("living-body")), ("show the living body", on("living-body")),
                   ("walk", on("walk")), ("start walking", on("walk")), ("make the body walk", on("walk")),
                   ("wave", on("wave")), ("wave hello", on("wave")), ("please wave", on("wave")), ("wave the arm", on("wave")),
                   ("stop walking", off("walk")), ("stop the wave", off("wave")), ("turn off the living body", off("living-body")),
                   ("stop", off("all")), ("raise the left arm", ("joint", (("id", "shoulder-joint"), ("side", "left"))))]:
    ok(f"{text!r} is the command", act0(ask(text)) == want)
for text in ("what is a wave", "why do we walk on two legs", "does the body come alive after death", "how does the living body work", "when does walking start",
             "walk me through the heart", "what makes a brain wave"):
    ok(f"question {text!r} is not an animation command", not any(a and a["name"] in ANIM for a in ask(text).actions))

# ---- final review: new animation words must not take over ordinary sentences ----
for text in ("walking is good for the heart", "walking uses which muscles", "walking and running use the hip", "wave of contraction in the heart",
             "show me the muscles used in walking", "show me how the knee works when walking", "show me how blood flows while walking", "show me a brain wave"):
    ok(f"sentence {text!r} is not an animation command", not any(a and a["name"] in ANIM for a in ask(text).actions))
ok("'bring the body to life please' is the command", act0(ask("bring the body to life please")) == on("living-body"))
ok("'stop walking please' still works", act0(ask("stop walking please")) == off("walk"))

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

ok("animate validates id and on", v("animate", {"id": "heartbeat", "on": True}) == {"name": "animate", "args": {"id": "heartbeat", "on": True}}
   and v("animate", {"id": "all", "on": False}) == {"name": "animate", "args": {"id": "all", "on": False}})
ok("animate rejects all/on, unknown ids, non-bool on and non-string ids", v("animate", {"id": "all", "on": True}) is None and v("animate", {"id": "x", "on": True}) is None
   and v("animate", {"id": "heartbeat", "on": "yes"}) is None and v("animate", {"id": ["heartbeat"], "on": True}) is None and v("animate", {}) is None)
ok("joint validates id and side, default both", v("joint", {"id": "elbow-joint", "side": "left"}) == {"name": "joint", "args": {"id": "elbow-joint", "side": "left"}}
   and v("joint", {"id": "knee-joint"}) == {"name": "joint", "args": {"id": "knee-joint", "side": "both"}})
ok("joint rejects unknown ids, bad sides and unhashable ids", v("joint", {"id": "liver"}) is None and v("joint", {"id": "elbow-joint", "side": "up"}) is None and v("joint", {"id": ["x"]}) is None)
ok("tempo validates direction", v("tempo", {"direction": "up"}) == {"name": "tempo", "args": {"direction": "up"}} and v("tempo", {"direction": "sideways"}) is None and v("tempo", {}) is None)
ok("animate, joint and tempo are rejected for the solar system", all(lesson.validate_action(n, a, SOLAR) is None for n, a in
   (("animate", {"id": "heartbeat", "on": True}), ("joint", {"id": "elbow-joint"}), ("tempo", {"direction": "up"}))))
ok("the intent prompt offers the new actions to the body only", all(w in lesson.intent_system_prompt(BODY) for w in ('"animate"', '"joint"', '"tempo"')) and '"animate"' not in lesson.intent_system_prompt(SOLAR))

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
