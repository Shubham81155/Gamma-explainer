import asyncio, json, sys, time
from websockets.asyncio.client import connect
sys.stdout.reconfigure(encoding='utf-8')
STEPS = [("tell me about the Sun", "sun"), ("tell me more about the Sun", "sun"), ("tell me more", "sun"), ("what else", "sun"),
         ("show me Mars", "sun"), ("tell me more", "mars")]
async def main():
    async with connect("ws://127.0.0.1:8765", max_size=2**22) as ws:
        await ws.recv()
        for q, sel in STEPS:
            t0 = time.perf_counter(); await ws.send(json.dumps({"type": "text", "text": q, "selected": sel}))
            say, src, m = [], [], {}
            while True:
                msg = await asyncio.wait_for(ws.recv(), 120)
                if isinstance(msg, bytes): continue
                d = json.loads(msg)
                if d["type"] == "say": say.append(d["text"])
                elif d["type"] == "sources": src = [s["title"] for s in d["items"]]
                elif d["type"] == "metrics": m = d; break
            print(f"\nYOU: {q}  (selected={sel})\n  AETHER: {' '.join(say)[:420]}\n  route={m.get('route')} sources={src} first_audio={m.get('first_audio_s')}s")
asyncio.run(main())
