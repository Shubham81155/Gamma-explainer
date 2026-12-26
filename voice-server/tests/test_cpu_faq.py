"""General CPU questions ("how does a CPU work"): the written answers, when they apply, and which model actions are allowed. No models needed.
Run from voice-server:  .venv\\Scripts\\python.exe -I tests/test_cpu_faq.py"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import lesson  # noqa: E402
import topics  # noqa: E402
from topics import cpu_faq  # noqa: E402

CPU, SOLAR = topics.get("cpu"), topics.get(None)
checks = []
ok = lambda name, cond: checks.append((name, bool(cond)))


def applies(text, selected=None):
    return cpu_faq.applies(text, lesson.interpret(text, selected, CPU), selected, CPU)


# ---- the data ----
ids = [e["id"] for e in cpu_faq.ENTRIES]
ok("ids are unique", len(ids) == len(set(ids)))
ok("every entry has questions and a short spoken answer", all(e["ask"] and 1 <= len(e["say"]) <= 4 for e in cpu_faq.ENTRIES))
asked = [cpu_faq.key(q) for e in cpu_faq.ENTRIES for q in e["ask"]]
ok("no question is listed twice", len(asked) == len(set(asked)))

# ---- without the embedding model, listed questions still match ----
faq = cpu_faq.Faq(None)
ok("a listed question finds its answer", (faq.find("How does a CPU work?") or {}).get("id") == "how-works")
ok("articles and politeness do not matter", (faq.find("please, how does the CPU work") or {}).get("id") == "how-works")
ok("an unrelated question finds nothing", faq.find("who won the football") is None)

# ---- when the written answers apply ----
for q in ("how does a cpu work", "What a CPU.", "why does a cpu get hot", "what is overclocking", "how fast is it"):
    ok(f"{q!r} is a general question", applies(q))
for q in ("what does the ALU do", "run an instruction", "show the cache", "why is the l3 cache slower", "open the solar system"):
    ok(f"{q!r} is left to the existing rules", not applies(q))
ok("'how fast is it' with a part selected is about that part", not applies("how fast is it", "ram"))
ok("'why does the cpu get hot' is general even with a part selected", applies("why does the cpu get hot", "lid"))
ok("the solar system has no CPU answers", not cpu_faq.applies("how does a cpu work", lesson.interpret("how does a cpu work", None, SOLAR), None, SOLAR))

listed = [q for e in cpu_faq.ENTRIES for q in e["ask"]]
missed = [q for q in listed if not applies(q)]
ok(f"no other rule takes a listed question: {missed}", not missed)
missed = [q for q in listed if "cpu" in q.split() and not applies(q, "lid")]
ok(f"a question about the CPU is not answered with the selected part: {missed}", not missed)
for q in ("what does it do", "tell me about it", "what does the lid do", "what is the alu in a cpu", "open the cpu", "reset"):
    ok(f"{q!r} with a part selected is left to the existing rules", not applies(q, "lid"))

# ---- actions the language model may take ----
ok("the model cannot reopen the open topic", lesson.model_action({"action": "topic", "id": "cpu"}, CPU) is None)
ok("the model can open another topic", lesson.model_action({"action": "topic", "id": "solar-system"}, CPU) == {"name": "topic", "args": {"id": "solar-system"}})
ok("from the landing the model can open any topic", lesson.model_action({"action": "topic", "id": "solar-system"}, SOLAR, home=True) is not None)
ok("other actions still work", lesson.model_action({"action": "select", "id": "alu"}, CPU) == {"name": "select", "args": {"id": "alu"}})
ok("'none' and rubbish do nothing", all(lesson.model_action(i, CPU) is None for i in ({"action": "none"}, {}, {"action": "explode"}, [], "x")))

bad = [n for n, good in checks if not good]
if bad:
    print("FAIL:\n  " + "\n  ".join(bad))
    sys.exit(1)
print(f"OK: {len(checks)} checks")
