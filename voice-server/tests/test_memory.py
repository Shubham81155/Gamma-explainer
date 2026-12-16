"""Unit tests for Gamma's memory (temp database; run: .venv\\Scripts\\python.exe -I tests/test_memory.py)."""
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from memory import Memory, KEEP_HISTORY

fails = 0


def check(label, cond):
    global fails
    print(("ok   " if cond else "FAIL ") + label)
    fails += not cond


with tempfile.TemporaryDirectory() as d:
    path = Path(d) / "m.db"
    m = Memory(path)
    check("starts empty", m.heard() == {} and m.summary()["questions"] == 0 and m.summary()["last_body"] is None)

    m.add_heard("sun", [1, 2]); m.add_heard("sun", [2, 3])
    m.record("sun", "tell me about the sun", "explain"); m.record("mars", "show me mars", "select"); m.record("sun", "tell me more", "more")
    m.record(None, "hello", "greeting")
    check("heard passages are de-duplicated", m.heard() == {"sun": {1, 2, 3}})
    s = m.summary()
    check("summary: most explored first, counts, last topic/question",
          s["topics"] == [("sun", 2), ("mars", 1)] and s["questions"] == 4 and s["last_body"] == "sun" and s["last_question"] == "hello")

    m.db.close(); m = Memory(path)
    check("persists across restarts", m.heard() == {"sun": {1, 2, 3}} and m.summary()["questions"] == 4)

    m.forget()
    check("forget wipes everything", m.heard() == {} and m.summary()["questions"] == 0 and m.summary()["topics"] == [])

    for i in range(KEEP_HISTORY + 30):
        m.record("venus", f"q{i}", "r")
    check("history is capped, newest kept", m.summary()["questions"] == KEEP_HISTORY and m.summary()["last_question"] == f"q{KEEP_HISTORY + 29}")
    m.record("venus", "x'); DROP TABLE history;--", "r")
    check("quotes in questions are safe", m.summary()["last_question"].startswith("x'); DROP") and m.summary()["questions"] == KEEP_HISTORY)
    m.db.close()

print("\nALL PASSED" if not fails else f"\n{fails} FAILED")
sys.exit(1 if fails else 0)
