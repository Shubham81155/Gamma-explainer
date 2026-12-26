"""Matching by meaning: phrasings that are NOT in cpu-faq.json reach the right answer, and unrelated questions reach none.
Needs the MiniLM model (download_models.py).  Run from voice-server:  .venv\\Scripts\\python.exe -I tests/test_cpu_faq_match.py"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, os.path.join(HERE, "..", "knowledge"))
from retrieve import Embedder  # noqa: E402
from topics import cpu_faq  # noqa: E402

faq = cpu_faq.Faq(Embedder())
WANT = [
    ("What a CPU.", "what-is"), ("so what exactly is a processor", "what-is"), ("can you explain how the processor works", "how-works"),
    ("how are instructions processed", "how-works"), ("why do processors heat up so much", "heat"), ("why does my computer get so warm", "heat"),
    ("why is cache memory needed", "why-cache"), ("what's the point of having a cache", "why-cache"),
    ("how many cores do processors usually have", "how-many-cores"), ("are more cores always better", "more-cores"),
    ("what does overclock mean", "overclocking"), ("who made the first processor", "history"), ("when was the cpu invented", "history"),
    ("how quick is a cpu", "speed"), ("what does gigahertz mean", "speed"), ("what's the difference between a gpu and a cpu", "gpu"),
    ("how are computer chips manufactured", "how-made"), ("how many transistors are inside a chip", "transistors"),
    ("what brand is this processor", "which-chip"), ("what happens when I hit a key on the keyboard", "key-press"),
    ("what happens when i turn the computer on", "startup"), ("why do computers use ones and zeros", "binary"),
    ("what is 64 bit", "bits"), ("why is my computer slow", "slow"), ("what is a thread", "threads"), ("can a computer run without a cpu", "without"),
]
NONE = ["who won the football", "what is the weather today", "how far away is the moon", "tell me a joke", "so i'm going to see you", "yeah",
        "what is your name", "how do i cook rice", "how many moons does jupiter have", "what time is it", "thank you", "how old are you"]
bad = []
for q, want in WANT:
    hit, score = faq.best(q)
    got = faq.find(q)
    print(f"{score:.2f} {want:15} {hit['id']:15} {q}")
    if not got or got["id"] != want:
        bad.append(f"{q!r}: wanted {want}, got {got and got['id']} (best {hit['id']} {score:.2f})")
for q in NONE:
    hit, score = faq.best(q)
    print(f"{score:.2f} {'-':15} {hit['id']:15} {q}")
    if faq.find(q):
        bad.append(f"{q!r}: wanted nothing, got {hit['id']} ({score:.2f})")
if bad:
    print("FAIL:\n  " + "\n  ".join(bad))
    sys.exit(1)
print(f"OK: {len(WANT) + len(NONE)} checks")
