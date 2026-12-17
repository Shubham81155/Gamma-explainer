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

bad = [name for name, ok in checks if not ok]
if bad:
    print("FAIL:\n  " + "\n  ".join(bad))
    sys.exit(1)
print(f"OK: {len(checks)} checks")
