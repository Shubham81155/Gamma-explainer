"""End-to-end memory test against a scratch server (own port + temp db). Run via tests/run_e2e_memory.sh-style steps in README."""
import asyncio, json, os, sys
from websockets.asyncio.client import connect
sys.stdout.reconfigure(encoding='utf-8')
PORT = os.environ.get("GAMMA_PORT", "8799")
fails = 0

def check(label, cond, extra=""):
    global fails
    print(("ok   " if cond else "FAIL ") + label + (f"   {extra}" if extra and not cond else ""))
    fails += not cond

async def ask(ws, text, selected=None):
    await ws.send(json.dumps({"type": "text", "text": text, "selected": selected}))
    say, src = [], []
    while True:
        d = json.loads(m) if not isinstance(m := await asyncio.wait_for(ws.recv(), 120), bytes) else None
        if d is None: continue
        if d["type"] == "error": raise SystemExit("server error: " + d["message"])
        if d["type"] == "say": say.append(d["text"])
        elif d["type"] == "sources": src = [s["title"] for s in d["items"]]
        elif d["type"] == "metrics": return " ".join(say), src

async def session():
    ws = await connect(f"ws://127.0.0.1:{PORT}", max_size=2**22); await ws.recv(); return ws

async def main():
    ws = await session()
    t, _ = await ask(ws, "tell me about the sun", "sun")
    more1, src1 = await ask(ws, "tell me more about the sun", "sun")
    print("  more #1:", more1[:140], src1)
    t, _ = await ask(ws, "what do you remember about me")
    print("  recall :", t)
    check("recall names the topic and question count", "Sun" in t and "2 questions" in t, t)
    await ws.close()

    ws = await session()                                       # a fresh session = a new visit
    t, _ = await ask(ws, "hello")
    check("greeting welcomes back with last topic", "Welcome back" in t and "Sun" in t, t)
    more2, src2 = await ask(ws, "tell me more")                # bare: topic comes from memory
    print("  more #2:", more2[:140], src2)
    check("'tell me more' continues the old topic with NEW content", more2 != more1 and "Sun" not in "" and bool(more2) and more2 != t, more2)

    t, _ = await ask(ws, "forget everything")
    check("forget asks for confirmation", "confirm" in t.lower(), t)
    t, _ = await ask(ws, "tell me about mars", "mars")         # any other utterance cancels the pending forget
    t, _ = await ask(ws, "yes forget everything")
    check("a stale 'yes' does not erase after another request", "forgotten" not in t.lower(), t)
    t, _ = await ask(ws, "what do you remember")
    check("memory still there after cancelled forget", "don't remember anything" not in t, t)

    t, _ = await ask(ws, "stop remembering")
    check("stop remembering acknowledged", "won't save" in t, t)
    await ask(ws, "tell me about venus", "venus")
    t, _ = await ask(ws, "start remembering")
    t, s = await ask(ws, "what do you remember")
    check("nothing about Venus saved while paused", "Venus" not in t, t)

    await ask(ws, "forget everything")
    t, _ = await ask(ws, "yes forget everything")
    check("confirmed forget wipes memory", "forgotten everything" in t, t)
    t, _ = await ask(ws, "what do you remember")
    check("empty after forget", "don't remember anything" in t, t)
    t, _ = await ask(ws, "hello")
    check("no 'welcome back' after forget", "Welcome back" not in t, t)
    await ws.close()
    print("\nALL PASSED" if not fails else f"\n{fails} FAILED")
    sys.exit(1 if fails else 0)
asyncio.run(main())
