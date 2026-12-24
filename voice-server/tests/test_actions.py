"""The server's action whitelist matches solar-system/src/data/actions.json (the browser side is checked by test/actions.test.js).
Run from voice-server:  .venv\\Scripts\\python.exe -I tests/test_actions.py"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import lesson  # noqa: E402
import topics  # noqa: E402

data = json.load(open(os.path.join(HERE, "..", "..", "solar-system", "src", "data", "actions.json"), encoding="utf-8"))["actions"]
shared = {a["name"] for a in data if a["scope"] == "shared"}
by_topic = {}
for a in data:
    if a["scope"] != "shared":
        by_topic.setdefault(a["scope"], set()).add(a["name"])

checks = [("shared actions match the server whitelist", shared == lesson.ACTIONS)]
for t in topics.all_topics():
    checks.append((f"{t.id}: topic actions match the manifest", set(t.actions) == by_topic.get(t.id, set())))
checks.append(("every manifest scope is a registered topic or 'shared'", set(by_topic) <= set(topics.registered_ids())))
checks.append(("time actions are the speed/pause/play trio", lesson.TIME_ACTIONS == {"speed", "pause", "play"}))
bad = [n for n, ok in checks if not ok]
for n, ok in checks:
    print(("ok   " if ok else "FAIL ") + n)
sys.exit(1 if bad else 0)
