"""Topic-derived prompts and memory name lookups used by server.py. No models needed.
Run from voice-server:  .venv\\Scripts\\python.exe -I tests/test_topic_routing.py"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, HERE)
import lesson  # noqa: E402
import topics  # noqa: E402
from _stub_topic import STUB  # noqa: E402

solar = topics.get(None)
p_solar = lesson.intent_system_prompt(solar)
p_stub = lesson.intent_system_prompt(STUB)
checks = [
    ("solar prompt lists every solar id", all(b in p_solar for b in solar.bodies)),
    ("solar prompt does not list stub ids", "foo" not in p_solar),
    ("solar prompt keeps time actions", '"action":"speed"' in p_solar and '"action":"pause"' in p_solar),
    ("stub prompt lists its id", "foo" in p_stub),
    ("stub prompt lists no planets", not any(b in p_stub for b in ("saturn", "mercury", "sun"))),
    ("stub prompt has no time actions", '"action":"speed"' not in p_stub and '"action":"pause"' not in p_stub),
    ("memory name for a solar id", lesson.memory_body_name("saturn") == "Saturn"),
    ("memory name for another topic's id", lesson.memory_body_name("foo") == "Foo"),
    ("memory name for an unknown id", lesson.memory_body_name("zzz") is None),
    ("memory name for empty id", lesson.memory_body_name("") is None and lesson.memory_body_name(None) is None),
    ("article a before consonant", lesson.with_article("planet") == "a planet"),
    ("article an before vowel", lesson.with_article("organ") == "an organ"),
    ("solar empty-memory line is unchanged", lesson.memory_empty_say(solar) == "I don't remember anything yet. Ask me about a planet and I'll keep track."),
    ("stub empty-memory line uses its noun", lesson.memory_empty_say(STUB) == "I don't remember anything yet. Ask me about a thing and I'll keep track."),
    ("unknown topic id routes to solar", topics.get("unknown-topic").id == "solar-system"),
]
bad = [n for n, ok in checks if not ok]
if bad:
    print("FAIL:\n  " + "\n  ".join(bad))
    sys.exit(1)
print(f"OK: {len(checks)} checks")
