import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
import lesson
tests=[("Show me Saturn.",None),("How many moons does Jupiter have?",None),("how long is a year on Neptune",None),
("tell me about Mars",None),("what about its day",'venus'),("Why is it so hot?",'venus'),("pause the simulation",None),
("make it go faster",None),("how many moons",None),("hello",None),("Which planet has the shortest day in the solar system?",None),
("Why does Venus spin backwards compared to Earth?",None),("tell me a joke",None),("take me to Mars please",None),("stop",None)]
for q,sel in tests:
    r=lesson.interpret(q,sel); print(f"{q!r:66} [{r.matched}] acts={[a['name'] if a else None for a in r.actions]} say={' | '.join(r.say)[:80]!r}")
for q, sel in [("tell me more about the sun", "sun"), ("tell me more", None), ("what else", "mars"), ("tell me about the sun", None)]:
    r = lesson.interpret(q, sel); print(f"{q!r:40} [{r.matched}] more={r.more} body={r.body!r}")
