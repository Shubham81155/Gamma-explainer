"""Topic registry and topic-aware lesson rules. No models needed.
Run from voice-server:  .venv\\Scripts\\python.exe -I tests/test_topics.py"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lesson  # noqa: E402
import topics  # noqa: E402
from _stub_topic import STUB  # noqa: E402

solar = topics.get(None)
checks = [
    ("default topic id", topics.get(None).id == "solar-system"),
    ("unknown topic falls back to default", topics.get("nonsense").id == "solar-system"),
    ("non-string topic ids fall back to default", all(topics.get(x).id == "solar-system" for x in (["x"], {"a": 1}, 5, True))),
    ("stub is registered", topics.get("stub").id == "stub"),
    ("find_body saturn", (topics.find_body("saturn") or {}).get("name") == "Saturn"),
    ("find_body searches other topics", (topics.find_body("foo") or {}).get("name") == "Foo"),
    ("find_body unknown", topics.find_body("zzz") is None),
    ("solar select saturn valid", lesson.validate_action("select", {"id": "saturn"}, solar) is not None),
    ("solar select unknown invalid", lesson.validate_action("select", {"id": "zzz"}, solar) is None),
    ("solar speed up valid", lesson.validate_action("speed", {"direction": "up"}, solar) is not None),
    ("no topic arg means default", lesson.validate_action("select", {"id": "saturn"}) is not None),
    ("stub rejects a solar id", lesson.validate_action("select", {"id": "saturn"}, STUB) is None),
    ("stub accepts its own id", lesson.validate_action("select", {"id": "foo"}, STUB) is not None),
    ("stub rejects speed", lesson.validate_action("speed", {"direction": "up"}, STUB) is None),
    ("stub rejects pause", lesson.validate_action("pause", {}, STUB) is None),
]
# A topic whose attribute_answer returns None must fall through instead of crashing.
r = lesson.interpret("how big is foo", None, STUB)
checks.append(("None attribute answer does not crash or match attr", not r.matched.startswith("attr:")))
r = lesson.interpret("hello", None, STUB)
checks.append(("greeting comes from the topic", r.say == [STUB.greeting]))
r = lesson.interpret("pause", None, STUB)
checks.append(("pause is not an action without time controls", all(a["name"] != "pause" for a in r.actions if a)))
r = lesson.interpret("show me foo", None, STUB)
checks.append(("show foo selects foo", [a["args"]["id"] for a in r.actions if a] == ["foo"]))

# Matching must not depend on the solar system: hyphenated ids, multi-word names, aliases, longest name first.
n = lesson._norm
checks += [
    ("hyphenated id matches spoken words", lesson.body_in(n("show me foo bar"), STUB) == "foo-bar"),
    ("hyphenated id matches as typed", lesson.body_in(n("show me foo-bar"), STUB) == "foo-bar"),
    ("alias matches", lesson.body_in(n("what is fubar"), STUB) == "foo-bar"),
    ("shorter name still matches alone", lesson.body_in(n("show me foo"), STUB) == "foo"),
    ("no body mentioned", lesson.body_in(n("show me the moon"), STUB) is None),
    ("show hyphenated body selects it", [a["args"]["id"] for a in lesson.interpret("show me foo bar", None, STUB).actions if a] == ["foo-bar"]),
    ("topic reset phrase works", lesson.interpret("go to the whole stub", None, STUB).matched == "reset"),
    ("solar reset phrase does not leak into stub", lesson.interpret("whole solar system", None, STUB).matched != "reset"),
    ("neutral reset phrase works everywhere", lesson.interpret("start over", None, STUB).matched == "reset"),
    ("topic help phrase works", lesson.interpret("what things are there", None, STUB).matched == "help"),
    ("solar help phrase does not leak into stub", lesson.interpret("list the planets", None, STUB).matched != "help"),
    ("solar filler words are stripped for solar", lesson._remainder("planet mars", solar) == set()),
    ("solar filler words are NOT stripped for stub", lesson._remainder("planet foo", STUB) == {"planet"}),
    ("topic filler words are stripped for stub", lesson._remainder("things foo", STUB) == set()),
]

bad = [name for name, ok in checks if not ok]
if bad:
    print("FAIL:\n  " + "\n  ".join(bad))
    sys.exit(1)
print(f"OK: {len(checks)} checks")
