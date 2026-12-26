"""Written answers to general CPU questions ("how does a CPU work", "why does it get hot"), from cpu-faq.json.
Questions are matched by meaning with the MiniLM embedder; without it, only the listed phrasings match."""
import json
import re
from pathlib import Path

DATA_PATH = Path(__file__).resolve().parent.parent.parent / "solar-system" / "src" / "data" / "cpu-faq.json"
ENTRIES = json.loads(DATA_PATH.read_text(encoding="utf-8"))["entries"]
MIN_SCORE = 0.62                              # cosine similarity; see tests/test_cpu_faq_match.py
_SKIP = set("a an the please gamma so okay ok hey can could you tell me".split())
_POINTS = re.compile(r"\b(?:it|its|it's|this|that|they|them)\b")
_WHOLE = re.compile(r"\b(?:cpus?|processors?|chips?|computers?)\b")


def key(text):
    """A question reduced to its words, without articles and politeness."""
    return " ".join(w for w in re.sub(r"[^a-z0-9\s]", " ", text.lower().replace("'", "")).split() if w not in _SKIP)


class Faq:
    def __init__(self, embedder=None):
        self.embedder = embedder
        self.rows = [(q, e) for e in ENTRIES for q in e["ask"]]
        self.exact = {key(q): e for q, e in self.rows}
        self.emb = embedder.embed([q for q, _ in self.rows]) if embedder else None

    def best(self, text):
        """(closest entry, similarity). Needs the embedder."""
        scores = self.emb @ self.embedder.embed([text.strip().lower().rstrip(".?!")])[0]
        i = int(scores.argmax())
        return self.rows[i][1], float(scores[i])

    def find(self, text):
        """The entry that answers `text`, or None."""
        hit = self.exact.get(key(text))
        if hit or self.emb is None:
            return hit
        entry, score = self.best(text)
        return entry if score >= MIN_SCORE else None


def applies(text, reply, selected, topic):
    """True if `text` may be a general question: it is not about one part, and the scripted rules had no firm answer to it."""
    if topic.id != "cpu":
        return False
    t = text.lower()
    whole = _WHOLE.search(t) is not None
    if reply.need_llm or reply.matched == "need-target":
        # "how fast is it" with a part selected is about that part, unless the whole chip is named
        return whole or not (selected in topic.bodies and _POINTS.search(t))
    # The rules answered about the selected part although the question names the CPU ("what is a cpu") or only loosely fits the part.
    about_part = reply.weak or reply.matched == "explain" or reply.matched.startswith("attr:")
    return about_part and (whole or (reply.weak and not _POINTS.search(t))) and not _names_part(t, topic)


def _names_part(t, topic):
    import lesson                             # lesson imports topics, so this cannot be at the top
    return lesson.body_in(lesson._norm(t), topic) is not None
