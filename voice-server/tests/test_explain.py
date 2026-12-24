"""Comparing parts, varying repeated lessons, simpler re-explanations. No models needed.
Run from voice-server:  .venv\\Scripts\\python.exe -I tests/test_explain.py"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
import explain as xp  # noqa: E402
import lesson  # noqa: E402
import topics  # noqa: E402

cpu, sol = topics.get("cpu"), topics.get("solar-system")
checks = []
n = lesson._norm

two = xp.find_two(n("how is cache different from RAM"))
checks.append(("generic 'cache' vs RAM finds two parts in order", two and [b for b, _ in two] == ["l1-cache", "ram"]))
two = xp.find_two(n("what is the difference between the ALU and the Sun"))
checks.append(("compares across topics", two == [("alu", "cpu"), ("sun", "solar-system")]))
checks.append(("longer name wins: 'l2 cache' is one part, not cache + l2", xp.find_two(n("l2 cache versus l3 cache")) == [("l2-cache", "cpu"), ("l3-cache", "cpu")]))
checks.append(("one part named twice is not a comparison", xp.find_two(n("mars versus mars")) is None))
checks.append(("only one part is not a comparison", xp.find_two(n("compare the sun")) is None))

r = lesson.interpret("how is cache different from RAM", None, cpu)
checks.append(("compare reply: two lines and the pair", r.matched == "compare" and len(r.say) == 2 and r.compare == ("l1-cache", "ram") and not r.actions))
r = lesson.interpret("mars vs earth", None, sol)
checks.append(("'vs' compares", r.matched == "compare" and r.compare == ("mars", "earth")))
r = lesson.interpret("compare the sun", None, sol)
checks.append(("a one-part 'compare' falls through to normal handling", r.matched != "compare"))
r = lesson.interpret("tell me about the alu", None, cpu)
checks.append(("a plain question is not hijacked", r.matched == "explain" and r.body == "alu"))

for phrase in ("explain that simpler", "say it in simple words", "explain it like I'm five", "i don't understand"):
    checks.append((f"{phrase!r} -> simplify", lesson.interpret(phrase, None, cpu).matched == "simplify"))
for phrase in ("say that again", "repeat that", "what did you say"):
    checks.append((f"{phrase!r} -> repeat", lesson.interpret(phrase, None, cpu).matched == "repeat"))
r = lesson.interpret("explain the alu simply", None, cpu)
checks.append(("'explain X simply' names the part", r.matched == "simplify" and r.body == "alu"))

alu = cpu.bodies["alu"]
first = xp.vary_explain(alu, 0)
checks.append(("first time is the full lesson", first == xp.split_sentences(alu["summary"]) + alu["facts"]))
second, third = xp.vary_explain(alu, 1), xp.vary_explain(alu, 2)
checks.append(("second time differs from the first", second != first and second[0] in xp.LEADS))
checks.append(("second and third differ from each other", second != third))
checks.append(("every varied sentence comes from the lesson or the openers", all(s in first or s in xp.LEADS for s in second + third)))
checks.append(("variation is deterministic", xp.vary_explain(alu, 1) == second))
nofacts = dict(alu, facts=[])
checks.append(("a part with no facts is never varied into nothing", xp.vary_explain(nofacts, 3) == xp.split_sentences(alu["summary"])))

checks.append(("simple fallback uses the part's one-line summary", xp.simple_fallback(["x. y."], alu)[0].startswith("In short: The arithmetic logic unit")))
checks.append(("simple fallback with nothing said asks for a part", "Ask me" in xp.simple_fallback([], None)[0]))
sys_, user = xp.contrast_prompt("l1-cache", "ram")
checks.append(("contrast prompt carries both parts and forbids new facts", "L1" in user and "RAM" in user and "ONLY" in sys_))

src = "The arithmetic logic unit does the sums and comparisons. It adds, subtracts and compares whole numbers."
checks.append(("plain rewrite with everyday words is accepted", xp.plain_ok("The ALU does math, like a smart calculator.", src)))
checks.append(("plain rewrite that invents a number is rejected", not xp.plain_ok("The ALU does 5 billion sums every second.", src)))
checks.append(("plain rewrite that is unrelated is rejected", not xp.plain_ok("Pizza is a tasty food people enjoy.", src)))
checks.append(("empty or very long rewrite is rejected", not xp.plain_ok("", src) and not xp.plain_ok("ALU " + "word " * 80, src)))

bad = [m for m, ok in checks if not ok]
for m, ok in checks:
    print(("ok   " if ok else "FAIL ") + m)
sys.exit(1 if bad else 0)
