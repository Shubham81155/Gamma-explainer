import sys, os, time
sys.stdout.reconfigure(encoding='utf-8')
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'knowledge'))
import retrieve
kb = retrieve.KnowledgeBase()
Q = [("What is the atmosphere of Venus made of?", "venus"), ("How hot is the surface of Venus?", "venus"),
     ("Who discovered Neptune?", "neptune"), ("What is the Great Red Spot?", "jupiter"),
     ("What are Saturn's rings made of?", "saturn"), ("Is there water on Mars?", "mars"),
     ("What is the surface gravity of Mars?", "mars"), ("Why does Uranus rotate on its side?", "uranus"),
     ("What causes the seasons on Earth?", "earth"), ("How was the Moon formed?", None),
     ("Which planet has the strongest winds?", None), ("What is the best pizza topping?", None)]
for q, body in Q:
    t0 = time.perf_counter(); r = kb.search(q, body=body, k=3); ms = (time.perf_counter() - t0) * 1000
    print(f"\nQ: {q}  [body={body}]  ({ms:.0f} ms)")
    for s, p in r: print(f"   {s:.2f} {p['source'][:4]} {p['title'][:34]:34} | {p['text'][:110]!r}")
