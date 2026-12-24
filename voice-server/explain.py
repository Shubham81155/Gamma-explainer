"""Helpers for comparing parts, varying repeated lessons and re-explaining simply. Pure functions: no models, no I/O."""
import re

import topics

# A bare word that names a whole family of parts: "cache vs RAM" should still compare something. Used only for comparing.
GENERIC = {"cache": "l1-cache", "memory": "ram", "the cache": "l1-cache"}

COMPARE_PHRASES = ("difference between", "different from", "differ from", "differs from", "compare",
                   " vs ", " versus ", "similar to", "same as")
SIMPLER_PHRASES = ("simpler", "simple words", "simple terms", "simply", "plain english", "plain words", "easier", "dumb it down",
                   "like i'm five", "like i am five", "like i'm 5", "like a kid", "for a kid", "i don't understand", "i dont understand",
                   "i don't get it", "i dont get it", "too complicated", "too hard", "in plain")
REPEAT_PHRASES = ("say that again", "repeat that", "repeat it", "say it again", "come again", "what did you say", "once more", "again please")
LEADS = ("Sure.", "Okay, here's the idea.", "Let's look at it.", "Here's how I'd put it.", "Quick tour.", "Good one to know.")


def _norm(t):
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s']", " ", t.lower())).strip()


def _forms(bid, b):
    forms = {_norm(bid), _norm(b.get("name", ""))} | {_norm(a) for a in b.get("aliases", [])}
    return {f for f in forms if f}


def find_two(t):
    """The first two different parts named in normalized text t, across every topic: [(body_id, topic_id), ...] or None.
    Longer names win ('l1 cache' beats 'cache'), and the order is the order spoken."""
    spans = []
    for topic in topics.all_topics():
        for bid, b in topic.bodies.items():
            for form in _forms(bid, b):
                for m in re.finditer(r"\b" + re.escape(form) + r"\b", t):
                    spans.append((m.start(), m.end(), bid, topic.id))
    for word, bid in GENERIC.items():
        for m in re.finditer(r"\b" + re.escape(word) + r"\b", t):
            spans.append((m.start(), m.end(), bid, topics.topic_of(bid)))
    spans.sort(key=lambda s: (-(s[1] - s[0]), s[0]))
    taken, chosen = [], []
    for s in spans:
        if any(s[0] < e and b < s[1] for b, e in taken):
            continue
        taken.append((s[0], s[1]))
        chosen.append(s)
    chosen.sort(key=lambda s: s[0])
    out, seen = [], set()
    for _, _, bid, tid in chosen:
        if bid not in seen:
            seen.add(bid)
            out.append((bid, tid))
    return out[:2] if len(out) >= 2 else None


def is_compare(t):
    return any(p in f" {t} " if p.startswith(" ") else re.search(r"\b" + re.escape(p) + r"\b", t) for p in COMPARE_PHRASES)


def is_simpler(t):
    return any(re.search(r"\b" + re.escape(p) + r"\b", t) for p in SIMPLER_PHRASES)


def is_repeat(t):
    return any(re.search(r"\b" + re.escape(p) + r"\b", t) for p in REPEAT_PHRASES)


def body_of(bid):
    return topics.find_body(bid)


def compare_lines(a_id, b_id):
    """One spoken line per part, straight from the lesson data."""
    a, b = body_of(a_id), body_of(b_id)
    return [f"{a['name']}: {a['summary']}", f"{b['name']}: {b['summary']}"]


def contrast_prompt(a_id, b_id):
    """(system, user) for the one-sentence contrast. The model may use only these facts."""
    a, b = body_of(a_id), body_of(b_id)
    def block(x):
        return f"{x['name']}: {x['summary']} " + " ".join(x.get("facts", [])[:3])
    system = ("You are Gamma, a friendly teaching assistant. In ONE short sentence that sounds natural spoken aloud, say the main "
              "difference between the two things, using ONLY the facts given. Do not add numbers or facts that are not given.")
    return system, f"{block(a)}\n{block(b)}"


def context_of(a_id, b_id):
    return " ".join(compare_lines(a_id, b_id)) + " " + " ".join(body_of(a_id).get("facts", [])[:3] + body_of(b_id).get("facts", [])[:3])


def split_sentences(text):
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+", text.strip()) if s.strip()]


def vary_explain(body, n):
    """What to say the n-th time a part is explained. The first time is the full lesson; later times use a different opener and
    a rotating pair of facts, so repeating a question does not replay the same speech."""
    full = split_sentences(body["summary"]) + list(body.get("facts", []))
    if n <= 0 or not body.get("facts"):
        return full
    facts = body["facts"]
    k = min(2, len(facts))
    picked = [facts[(n * k + i - k) % len(facts)] for i in range(k)]
    return [LEADS[(n - 1) % len(LEADS)]] + split_sentences(body["summary"])[:1] + picked


def simple_prompt(text):
    system = ("You are Gamma, a friendly teaching assistant. Rewrite the text for a curious ten-year-old in two short, plain "
              "sentences. Use everyday words and one small comparison if it helps. Use ONLY facts in the text. No lists.")
    return system, text


def simple_fallback(say, body=None):
    """Plain, safe answer when the model is offline or drifts: the part's one-sentence summary, else the first sentence said."""
    if body and body.get("summary"):
        first = split_sentences(body["summary"])[0]
        return [f"In short: {first}"]
    first = [x for x in split_sentences(" ".join(say)) if x not in LEADS][:1]
    return [f"In short: {first[0]}"] if first else ["I don't have anything to simplify yet. Ask me about a part first."]


def plain_ok(out, src):
    """Guard for a simpler rewrite. Everyday words are the point, so unlike the strict word check this only rejects a rewrite that
    adds numbers the lesson never gave, runs long, or shares nothing with the original."""
    if not out.strip() or len(out.split()) > 60:
        return False
    low = src.lower()
    if any(num.strip(",.") and num.strip(",.") not in low for num in re.findall(r"\d[\d,.]*", out)):
        return False
    stems = {w[:5] for w in re.findall(r"[a-z]{3,}", low)}
    return any(w[:5] in stems for w in re.findall(r"[a-z]{3,}", out.lower()) if w not in {"the", "and", "like", "that", "with", "for"})
