"""Topic navigation: opening a topic, coming-soon topics, returning to the landing. No models needed.
Run from voice-server:  .venv\\Scripts\\python.exe -I tests/test_navigation.py"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
import lesson  # noqa: E402
import topics  # noqa: E402
from _stub_topic import STUB  # noqa: E402


def first(reply):
    a = reply.actions[0] if reply.actions else None
    return (a["name"], a["args"].get("id")) if a else None


def says(reply):
    return " ".join(reply.say)


solar = topics.get(None)
checks = []
for text in ("open the solar system", "take me to the solar system", "solar system", "the solar system", "switch to the solar system"):
    r = lesson.interpret(text, None, solar)
    checks.append((f"{text!r} opens the solar system", (r.matched, first(r)) == ("open-topic", ("topic", "solar-system"))))
# The human body is not part of the app: asking for it never navigates and never crashes (it falls through to the normal handling).
for text in ("go to the human body", "show me anatomy", "human body", "open the human body please"):
    for home_flag in (False, True):
        r = lesson.interpret(text, None, solar, home=home_flag)
        acts = [a for a in r.actions if a]
        checks.append((f"{text!r} (home={home_flag}) does not navigate to a body topic",
                       r.matched not in ("open-topic", "coming-soon") and not any(a["name"] == "topic" and a["args"]["id"] != "home" for a in acts)))
# A topic that is listed but has no scene yet is never opened; a stand-in plays that role here.
topics.COMING_SOON["stub-soon"] = "Stub Soon"
topics.NAV["stub-soon"] = ("stub soon",)
topics.NAMES["stub-soon"] = "Stub Soon"
for text in ("open stub soon", "go to the stub soon", "stub soon"):
    r = lesson.interpret(text, None, solar)
    checks.append((f"{text!r} is coming soon, no navigation", r.matched == "coming-soon" and not r.actions and "isn't ready" in says(r)))
r = lesson.interpret("open stub soon", None, solar)
checks.append(("coming-soon reply offers what exists", "Solar System" in says(r) and "Human Body" not in says(r)))
checks.append(("an unbuilt topic is not a valid action", lesson.validate_action("topic", {"id": "stub-soon"}, solar) is None))
del topics.COMING_SOON["stub-soon"], topics.NAV["stub-soon"], topics.NAMES["stub-soon"]
for text in ("main menu", "back to the start", "home screen", "take me to the start screen"):
    r = lesson.interpret(text, None, solar)
    checks.append((f"{text!r} goes home", (r.matched, first(r)) == ("go-home", ("topic", "home"))))
checks.append(("'go home' still resets the view", lesson.interpret("go home", "mars", solar).matched == "reset"))
checks.append(("'tell me about the solar system' is not navigation", lesson.interpret("tell me about the solar system", None, solar).matched != "open-topic"))
checks.append(("navigation works in any topic", first(lesson.interpret("open the solar system", None, STUB)) == ("topic", "solar-system")))
checks.append(("'whole solar system' inside a topic still resets", lesson.interpret("show me the whole solar system", None, solar).matched == "reset"))

# On the landing (home=True)
r = lesson.interpret("show me the whole solar system", None, solar, home=True)
checks.append(("landing: 'whole solar system' opens it", (r.matched, first(r)) == ("open-topic", ("topic", "solar-system"))))
r = lesson.interpret("hello", None, solar, home=True)
checks.append(("landing greeting names only the solar system", r.matched == "greeting" and "Solar System" in says(r) and "Human Body" not in says(r)))
r = lesson.interpret("what can you do", None, solar, home=True)
checks.append(("landing help names only the solar system", r.matched == "help" and "Solar System" in says(r) and "Human Body" not in says(r)))
checks.append(("greeting inside a topic is unchanged", "any planet" in says(lesson.interpret("hello", None, solar))))

# Action validation
v = lambda args: lesson.validate_action("topic", args, solar)
checks += [
    ("topic home is valid", v({"id": "home"}) == {"name": "topic", "args": {"id": "home"}}),
    ("topic solar-system is valid", v({"id": "solar-system"}) is not None),
    ("human-body is no longer a valid topic action", v({"id": "human-body"}) is None),
    ("the human body is not registered", "human-body" not in topics.registered_ids() and "human-body" not in topics.NAV),
    ("unknown topic id is invalid", v({"id": "zzz"}) is None),
    ("non-string id is invalid and does not raise", v({"id": ["x"]}) is None),
    ("missing args is invalid", lesson.validate_action("topic", None, solar) is None),
    ("select with an unhashable id does not raise", lesson.validate_action("select", {"id": ["x"]}, solar) is None),
    ("registered ids include solar-system", "solar-system" in topics.registered_ids()),
    ("display names", topics.display_name("solar-system") == "Solar System" and topics.display_name("human-body") is None),
]

# ---- Navigation must only match a whole command; solar-system questions and commands keep their old answers ----
def not_nav(text, topic=solar, home=False):
    r = lesson.interpret(text, None, topic, home)
    return r.matched not in ("open-topic", "coming-soon", "go-home")

for text in ("how did the solar system start", "what's the best way to explore the solar system", "show me the planets with rings",
             "start the planets", "planets", "show me how the sun affects the human body", "tell me about the human body",
             "how many planets are in the solar system"):
    checks.append((f"{text!r} is not navigation", not_nav(text)))
r = lesson.interpret("show me the biggest planet in the solar system", None, solar)
checks.append(("biggest planet question keeps its superlative answer", (r.matched, first(r)) == ("superlative", ("select", "jupiter"))))
r = lesson.interpret("show me earth's place in the solar system", None, solar)
checks.append(("show me earth ... still selects earth", first(r) == ("select", "earth")))
for text in ("open the solar system please", "please take me to the solar system", "can you open the solar system", "show me the planets", "let's see the solar system"):
    r = lesson.interpret(text, None, solar)
    checks.append((f"{text!r} is navigation", r.matched == "open-topic"))
checks.append(("bare 'planets' only counts with a verb", lesson.interpret("planets", None, solar).matched != "open-topic"))

# ---- On the landing there is no scene: scene commands open the topic first or say to pick one ----
def home(text, selected=None):
    return lesson.interpret(text, selected, solar, home=True)

for text in ("reset", "pause", "start over", "go home", "make it faster", "how many moons"):
    r = home(text)
    checks.append((f"landing: {text!r} asks for a topic, no scene action", r.matched == "need-topic" and not r.actions and "first" in says(r)))
r = home("tell me about mars")
checks.append(("landing: 'tell me about mars' opens the topic then selects", [(a["name"], a["args"].get("id")) for a in r.actions if a] == [("topic", "solar-system"), ("select", "mars")]))
r = home("which planet has the most moons")
checks.append(("landing: superlative opens the topic first", first(r) == ("topic", "solar-system")))
r = home("tell me more")
checks.append(("landing: 'tell me more' opens the topic first and still asks for more", first(r) == ("topic", "solar-system") and r.more))
checks.append(("landing: a plain question is untouched", home("tell me a joke").matched == "llm"))
checks.append(("inside a topic, 'reset' is unchanged", lesson.interpret("reset", None, solar).matched == "reset"))

bad = [n for n, ok in checks if not ok]
if bad:
    print("FAIL:\n  " + "\n  ".join(bad))
    sys.exit(1)
print(f"OK: {len(checks)} checks")
