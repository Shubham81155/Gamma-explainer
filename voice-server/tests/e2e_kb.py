"""Knowledge questions through the running server: reply text, sources, latency."""
import asyncio, json, sys, time
from websockets.asyncio.client import connect
sys.stdout.reconfigure(encoding='utf-8')
QS = [("What is the atmosphere of Venus made of?", None), ("Who discovered Neptune?", None), ("What is the Great Red Spot?", "jupiter"),
      ("What are Saturn's rings made of?", None), ("Is there water on Mars?", None), ("Why does Uranus rotate on its side?", None),
      ("What causes the seasons on Earth?", None), ("How was the Moon formed?", None), ("What is the best pizza topping?", None),
      ("Who was the first person to walk on the Moon?", None)]
async def main():
    async with connect("ws://127.0.0.1:8765", max_size=2**22) as ws:
        print("server:", json.loads(await ws.recv()))
        for q, sel in QS:
            t0 = time.perf_counter(); await ws.send(json.dumps({"type": "text", "text": q, "selected": sel}))
            say, src, m = [], [], {}
            while True:
                msg = await asyncio.wait_for(ws.recv(), 120)
                if isinstance(msg, bytes): continue
                d = json.loads(msg)
                if d["type"] == "say": say.append(d["text"])
                elif d["type"] == "sources": src = [s["title"] for s in d["items"]]
                elif d["type"] == "metrics": m = d; break
                elif d["type"] == "error": print("ERROR", d); break
            print(f"\nQ: {q}\n   A: {' '.join(say)}\n   sources: {src}\n   route={m.get('route')} llm={m.get('llm_s')}s first_audio={m.get('first_audio_s')}s")
asyncio.run(main())
