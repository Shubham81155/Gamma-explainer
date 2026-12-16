"""End-to-end test against a running server: text path, audio path (STT), LLM fallback, interrupt."""
import asyncio, json, sys, os, wave, time
import numpy as np
from websockets.asyncio.client import connect

HERE = os.path.dirname(__file__)
def wav16k(path):
    with wave.open(path) as w:
        sr = w.getframerate(); a = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32)
    t = np.linspace(0, len(a) - 1, int(len(a) * 16000 / sr))
    return np.interp(t, np.arange(len(a)), a).astype(np.int16).tobytes()

async def turn(ws, send, label):
    t0 = time.perf_counter(); await send()
    audio = 0; events = []
    while True:
        m = await asyncio.wait_for(ws.recv(), 90)
        if isinstance(m, bytes): audio += len(m); continue
        d = json.loads(m)
        if d["type"] in ("transcript", "action", "say", "error"): events.append({k: v for k, v in d.items() if k != "type"} | {"type": d["type"]})
        if d["type"] == "metrics": metrics = d
        if d["type"] == "error": break
        if d["type"] == "metrics": break
        if d["type"] == "state" and d["state"] == "LISTENING": break
    print(f"\n[{label}] wall={time.perf_counter()-t0:.1f}s audio={audio/2/22050:.1f}s")
    for e in events: print("   ", e)
    if 'metrics' in locals(): print("    metrics:", {k: v for k, v in metrics.items() if k != "type"})

async def main():
    async with connect("ws://127.0.0.1:8765", max_size=2**22) as ws:
        hello = json.loads(await ws.recv()); print("server:", hello)
        await turn(ws, lambda: ws.send(json.dumps({"type": "text", "text": "tell me about Saturn", "selected": None})), "text: scripted explain")
        await turn(ws, lambda: ws.send(json.dumps({"type": "text", "text": "how many moons does Jupiter have", "selected": None})), "text: attribute")
        pcm = wav16k(os.path.join(HERE, "..", "samples", "s2.wav"))
        async def send_audio():
            await ws.send(pcm); await ws.send(json.dumps({"type": "utterance.end", "selected": None}))
        if hello.get("stt"): await turn(ws, send_audio, "audio: 'Show me Saturn and tell me about its rings'")
        else: print("\n[audio] SKIPPED: server reports speech recognition unavailable")
        await turn(ws, lambda: ws.send(json.dumps({"type": "text", "text": "tell me a joke", "selected": "mars"})), "text: LLM fallback")
        # interrupt test: start a long answer then interrupt it
        await ws.send(json.dumps({"type": "text", "text": "tell me about Jupiter"}))
        got = 0
        while got == 0:
            m = await asyncio.wait_for(ws.recv(), 60)
            if isinstance(m, bytes): got += 1
        await ws.send(json.dumps({"type": "interrupt"}))
        t = time.perf_counter(); extra = 0
        try:
            while time.perf_counter() - t < 3:
                m = await asyncio.wait_for(ws.recv(), 1)
                if isinstance(m, bytes): extra += 1
        except asyncio.TimeoutError: pass
        print(f"\n[interrupt] binary chunks after interrupt: {extra} (expect a few at most, then silence)")
asyncio.run(main())
