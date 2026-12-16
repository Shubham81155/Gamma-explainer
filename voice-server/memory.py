"""Gamma's memory: one local SQLite file for the one person using this PC. Nothing leaves the machine.

Stored: the knowledge passages already spoken ("tell me more" skips them across visits), and the questions asked
with the topic each was about. It can be wiped by voice ("forget everything").
"""
import sqlite3
import time
from pathlib import Path

KEEP_HISTORY = 500          # most recent questions kept


class Memory:
    def __init__(self, path):
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(str(path))
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL NOT NULL,
                                               body TEXT, question TEXT NOT NULL, route TEXT);
            CREATE TABLE IF NOT EXISTS heard(body TEXT NOT NULL, passage INTEGER NOT NULL, PRIMARY KEY(body, passage));
        """)
        self.db.commit()

    # ---- remembering
    def record(self, body, question, route):
        self.db.execute("INSERT INTO history(ts, body, question, route) VALUES(?,?,?,?)",
                        (time.time(), body, str(question)[:300], route))
        self.db.execute("DELETE FROM history WHERE id NOT IN (SELECT id FROM history ORDER BY id DESC LIMIT ?)", (KEEP_HISTORY,))
        self.db.commit()

    def heard(self):
        """{body id: set(passage ids already spoken)}"""
        out = {}
        for body, passage in self.db.execute("SELECT body, passage FROM heard"):
            out.setdefault(body, set()).add(passage)
        return out

    def add_heard(self, body, ids):
        self.db.executemany("INSERT OR IGNORE INTO heard(body, passage) VALUES(?,?)", [(body, int(i)) for i in ids])
        self.db.commit()

    # ---- recalling
    def summary(self):
        """{topics: [(body, count)] most explored first, questions: int, last_body, last_question}"""
        topics = [(b, n) for b, n in self.db.execute(
            "SELECT body, COUNT(*) c FROM history WHERE body IS NOT NULL GROUP BY body ORDER BY c DESC, MAX(id) DESC")]
        n = self.db.execute("SELECT COUNT(*) FROM history").fetchone()[0]
        last = self.db.execute("SELECT question FROM history ORDER BY id DESC LIMIT 1").fetchone()
        last_body = self.db.execute("SELECT body FROM history WHERE body IS NOT NULL ORDER BY id DESC LIMIT 1").fetchone()
        return {"topics": topics, "questions": n, "last_body": last_body[0] if last_body else None,
                "last_question": last[0] if last else None}

    # ---- forgetting
    def forget(self):
        """Delete everything remembered."""
        self.db.execute("DELETE FROM history")
        self.db.execute("DELETE FROM heard")
        self.db.commit()
