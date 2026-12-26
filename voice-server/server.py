"""Gamma voice server: WebSocket <-> STT (faster-whisper) -> scripted lesson logic / local LLM (Ollama) -> TTS (Piper).

Run:  .venv\\Scripts\\python.exe server.py
Listens on 127.0.0.1 only. Browser origins other than localhost are rejected.

Protocol (browser <-> server)
  browser -> server  binary : PCM16 mono 16 kHz audio of ONE utterance (sent while the user speaks)
  browser -> server  JSON   : {"type":"utterance.end","selected":"earth","topic":"solar-system"}   process the buffered audio
                              "build" is optional: the ids of the CPU build steps already placed while Build mode is open.
                              "topic" is optional: missing or unknown means "solar-system"; "home" means the landing (no topic open).
                              {"type":"interrupt"}                           barge-in: stop everything now
  server -> browser  JSON   : {"type":"ready"} {"type":"state","state":"PROCESSING|SPEAKING|LISTENING"}
                              {"type":"transcript","text":"..."} {"type":"action","name":"select","args":{...}}
                              action names: select, speed, pause, play, reset, and topic ({"id":"home|solar-system"}: open a topic or
                              return to the landing)
                              {"type":"say","text":"..."} {"type":"audio.start","sampleRate":22050}
                              {"type":"audio.end"} {"type":"metrics",...} {"type":"error","message":"..."}
  server -> browser  binary : PCM16 mono audio chunks (between audio.start and audio.end)
"""
import sys, types, os, re, json, time, asyncio, logging, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

# Windows Application Control blocks PyAV's DLL on this machine. faster-whisper only uses PyAV to decode audio
# FILES; we pass numpy arrays, so a stub module is enough and the blocked DLL is never loaded.
if "av" not in sys.modules:
    sys.modules["av"] = types.ModuleType("av")

import numpy as np
from piper import PiperVoice
from stt_onnx import WhisperOnnx
try:  # optional fallback engine; may be blocked by Windows Smart App Control (ctranslate2 native DLL)
    from faster_whisper import WhisperModel
    STT_IMPORT_ERROR = None
except Exception as _e:
    WhisperModel, STT_IMPORT_ERROR = None, str(_e)
from websockets.asyncio.server import serve

import lesson
import explain as xp
import topics
from topics import cpu_faq
sys.path.insert(0, str(Path(__file__).resolve().parent / "knowledge"))

HERE = Path(__file__).resolve().parent
HOST, PORT = "127.0.0.1", int(os.environ.get("GAMMA_PORT", "8765"))
ALLOWED_ORIGINS = [f"http://{h}:{p}" for h in ("localhost", "127.0.0.1") for p in (5173, 4173, 4174, 3000)]
STT_MODEL = os.environ.get("GAMMA_STT", "base.en")
VOICE_PATH = os.environ.get("GAMMA_VOICE", str(HERE / "models" / "en_US-lessac-medium.onnx"))
LLM_MODEL = os.environ.get("GAMMA_LLM", "qwen2.5:1.5b")
OLLAMA = os.environ.get("OLLAMA_HOST", "http://127.0.0.1:11434")
MAX_AUDIO_BYTES = 16000 * 2 * 20          # 20 s of 16 kHz PCM16 per utterance
LLM_TIMEOUT_S = 25

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("gamma")

# ---------------------------------------------------------------- memory (one profile, local file)
MEM_PATH = os.environ.get("GAMMA_MEMORY", str(HERE / "data" / "memory.db"))
MEM = None
if MEM_PATH.lower() != "off":
    try:
        from memory import Memory
        MEM = Memory(MEM_PATH)
    except Exception as e:                       # memory is optional: never stop the voice server for it
        log.warning("memory disabled: %s", e)

# One worker thread for heavy models so STT, LLM and TTS never fight over the same CPU cores.
POOL = ThreadPoolExecutor(max_workers=1)

# STT engine order: onnxruntime Whisper (works under Smart App Control) -> faster-whisper -> none (no speech input; the browser disables the Talk button).
STT, STT_ENGINE = None, None
_onnx_dir = HERE / "models" / f"whisper-{STT_MODEL}"
if os.environ.get("GAMMA_STT_ENGINE", "onnx") == "onnx" and _onnx_dir.exists():
    try:
        log.info("loading STT (onnxruntime) %s ...", _onnx_dir.name)
        STT, STT_ENGINE = WhisperOnnx(_onnx_dir), "onnx"
    except Exception as e:
        log.error("onnx STT failed to load: %s", e)
if STT is None and WhisperModel is not None:
    try:
        log.info("loading STT (faster-whisper) %s ...", STT_MODEL)
        STT, STT_ENGINE = WhisperModel(STT_MODEL, device="cpu", compute_type="int8", cpu_threads=4), "faster-whisper"
    except Exception as e:
        log.error("faster-whisper failed to load: %s", e)
if STT is None:
    log.error("Speech recognition UNAVAILABLE (voice input is off). faster-whisper import: %s", STT_IMPORT_ERROR)
log.info("loading TTS voice %s ...", Path(VOICE_PATH).name)
TTS = PiperVoice.load(VOICE_PATH)
KB = None
try:
    import retrieve
    KB = retrieve.KnowledgeBase()
    log.info("knowledge base loaded: %d passages", len(KB.passages))
except Exception as e:
    log.warning("knowledge base unavailable (%s). Run knowledge/fetch_corpus.py and knowledge/build_index.py", e)
FAQ = cpu_faq.Faq(KB.embedder if KB else None)   # written answers to general CPU questions
NOT_SURE = topics.get(None).not_sure          # knowledge-base answers are solar-system only


# ---------------------------------------------------------------- blocking helpers (run in POOL)
def stt_blocking(pcm: bytes, prompt: str) -> str:
    if STT is None:
        raise RuntimeError("Speech recognition is unavailable on this machine right now.")
    if STT_ENGINE == "onnx":
        return STT.transcribe(pcm, prompt=prompt)
    audio = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0
    segs, _ = STT.transcribe(audio, language="en", beam_size=1, vad_filter=False, initial_prompt=prompt)
    return " ".join(s.text.strip() for s in segs).strip()


def tts_blocking(text: str):
    sr, parts = 22050, []
    for ch in TTS.synthesize(text):
        sr = ch.sample_rate
        parts.append(ch.audio_int16_bytes)
    return sr, b"".join(parts)


def _ollama(messages, fmt=None, num_predict=100):
    body = {"model": LLM_MODEL, "messages": messages, "stream": False, "keep_alive": "30m",
            "options": {"num_predict": num_predict, "temperature": 0.2, "num_ctx": 1536}}
    if fmt:
        body["format"] = fmt
    req = urllib.request.Request(OLLAMA + "/api/chat", json.dumps(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=LLM_TIMEOUT_S) as r:
        return json.loads(r.read())["message"]["content"].strip()


RAG_SYS = ("You are Gamma, a friendly teaching assistant for a Solar System lesson. Answer the question using ONLY the "
           "numbered passages. Reply in one to three short sentences that sound natural when spoken aloud. No lists, no "
           "citation numbers. Do not add facts that are not in the passages. If the passages do not answer the "
           "question, say you are not sure.")
KB_MIN, KB_CONFIDENT, KB_K, PASSAGE_WORDS = 0.40, 0.50, 3, 95
MORE_WORDS = 80
STOPW = set("the a an of is are was were to in on and it its this that with for as at be by from or not has have had which "
            "their they them these those there here can will also very more most some than then into over about".split())


def _trim(text, n=PASSAGE_WORDS):
    w = text.split()
    return text if len(w) <= n else " ".join(w[:n]) + "..."


def grounded(answer: str, context: str) -> bool:
    """Cheap hallucination guard for a small model: numbers and most content words must come from the passages."""
    ctx = context.lower()
    for num in re.findall(r"\d[\d,.]*", answer):
        if num.strip(",.") and num.strip(",.") not in ctx:
            return False
    words = [w for w in re.findall(r"[a-z]{4,}", answer.lower()) if w not in STOPW]
    if not words:
        return True
    hit = sum(1 for w in words if w[:5] in ctx)
    return hit / len(words) >= 0.6


def earlier(recent):
    """One line of conversation context so follow-ups like 'and how big is it?' make sense to the small model."""
    return f"Earlier question: {_trim(recent[-1], 20)}\n" if recent else ""


def kb_answer(text, selected, results, recent=()):
    """Rephrase retrieved passages with the local LLM. Returns (sentences, sources)."""
    ctx = "\n".join(f"[{i + 1}] {_trim(p['text'])}" for i, (_, p) in enumerate(results))
    sources = []
    for _, p in results:
        item = {"title": p["title"], "url": p["url"], "license": p["license"]}
        if item not in sources:
            sources.append(item)
    try:
        reply = _ollama([{"role": "system", "content": RAG_SYS},
                         {"role": "user", "content": f"{earlier(recent)}Passages:\n{ctx}\n\nQuestion: {text}"}], num_predict=90)
    except Exception as e:
        log.warning("rag call failed: %s", e)
        return ["Sorry, my language model is not responding right now."], []
    if not grounded(reply, ctx):
        log.info("ungrounded answer rejected: %r", reply)
        best = lesson._split_sentences(_trim(results[0][1]["text"], 45))[:2]   # fall back to reading the best passage
        return best, sources[:1]
    return lesson._split_sentences(reply) or [NOT_SURE], sources


MORE_SYS = ("You are Gamma, a friendly teaching assistant. Using ONLY the numbered passages, tell the user one or two new, "
            "interesting thing about {name} in two or three short sentences that sound natural when spoken. No lists, "
            "no citation numbers. Do not add facts that are not in the passages.")


def more_blocking(body, heard, topic):
    """'Tell me more': passages about `body` that have not been spoken yet. Returns (sentences, sources, used_ids)."""
    name = topic.bodies[body]["name"] if body in topic.bodies else body
    if KB is None or topic.id != topics.DEFAULT_TOPIC_ID:
        return ["I don't have any more details on that."], [], []
    cands = KB.search(f"interesting facts about {name}", body=body, k=8, min_score=0.2, exclude=heard)
    prose = [(sc, p) for sc, p in cands if "Fact Sheet" not in p["title"]]     # table rows are for numeric questions only
    results = prose[:1]                                                       # one passage: faster and fewer mix-ups
    if not results:
        return [f"That is everything I know about {name}. Ask me something specific."], [], []
    ctx = "\n".join(f"[{i + 1}] {_trim(p['text'], MORE_WORDS)}" for i, (_, p) in enumerate(results))
    sources = []
    for _, p in results:
        item = {"title": p["title"], "url": p["url"], "license": p["license"]}
        if item not in sources:
            sources.append(item)
    ids = [p["id"] for _, p in results]
    try:
        reply = _ollama([{"role": "system", "content": MORE_SYS.format(name=name)},
                         {"role": "user", "content": f"Passages:\n{ctx}\n\nTell me something new about {name}."}], num_predict=80)
    except Exception as e:
        log.warning("more call failed: %s", e)
        return ["Sorry, my language model is not responding right now."], [], []
    if not grounded(reply, ctx):
        log.info("ungrounded 'more' answer rejected: %r", reply)
        return lesson._split_sentences(_trim(results[0][1]["text"], 45))[:2], sources[:1], ids[:1]
    return lesson._split_sentences(reply), sources, ids


def llm_blocking(text: str, selected, topic, recent=(), home=False):
    """Fallback for requests the scripted rules did not handle. Returns (actions, sentences, sources)."""
    body = lesson.body_in(lesson._norm(text), topic) or (selected if selected in topic.bodies else None)
    results = []
    if KB is not None and topic.id == topics.DEFAULT_TOPIC_ID:
        results = KB.search(text, body=body, k=KB_K, min_score=KB_MIN)
        if not results and body:                       # nothing on that body: try the whole corpus
            results = KB.search(text, body=None, k=KB_K, min_score=KB_MIN)
    confident = bool(results) and results[0][0] >= KB_CONFIDENT
    if not confident:                                   # might be a command the rules missed: ask for a JSON action
        try:
            intent = json.loads(_ollama([{"role": "system", "content": lesson.intent_system_prompt(topic)}, {"role": "user", "content": text}], fmt="json", num_predict=50))
        except Exception as e:
            log.warning("intent call failed: %s", e)
            intent = {"action": "none"}
        act = lesson.model_action(intent, topic, home)
        if act:                                          # only whitelisted, validated actions reach the browser
            return [act], [topics.intro(act["args"]["id"]) if act["name"] == "topic" and act["args"]["id"] != "home" else "Okay."], []
    if not results:
        return [], [topic.not_sure], []
    sentences, sources = kb_answer(text, selected, results, recent)
    return [], sentences, sources


# ---------------------------------------------------------------- memory commands
def contrast_blocking(a_id, b_id):
    """One grounded sentence on how two parts differ; [] if the model is offline or strays from the lesson facts."""
    system, user = xp.contrast_prompt(a_id, b_id)
    try:
        out = _ollama([{"role": "system", "content": system}, {"role": "user", "content": user}], num_predict=60)
    except Exception as e:
        log.warning("contrast call failed: %s", e)
        return []
    sents = xp.split_sentences(out)[:1]
    return sents if sents and grounded(out, xp.context_of(a_id, b_id)) else []


def simplify_blocking(text, body):
    """Rewrite `text` in plain words with the local model; fall back to the part's one-line summary if it strays."""
    system, user = xp.simple_prompt(text)
    try:
        out = _ollama([{"role": "system", "content": system}, {"role": "user", "content": user}], num_predict=80)
    except Exception as e:
        log.warning("simplify call failed: %s", e)
        out = ""
    sents = xp.split_sentences(out)[:3]
    if sents and xp.plain_ok(out, text):
        return sents
    return xp.simple_fallback([text], body)


def _mnorm(text):
    return " " + re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", text.lower().replace("'", ""))).strip() + " "


M_WHAT = ("what do you remember", "what do you know about me", "what have we talked about", "what did we talk about",
          "what have i asked", "what have we covered")
M_FORGET = ("forget everything", "forget all", "delete my memory", "delete my history", "clear my memory",
            "clear your memory", "erase your memory", "wipe your memory", "erase my history")
M_CONFIRM = ("yes forget everything", "yes forget all", "yes delete", "yes erase", "yes clear", "confirm forget")
M_STOP = ("stop remembering", "dont remember this", "do not remember this", "pause memory", "private mode")
M_START = ("start remembering", "remember again", "resume memory", "resume remembering")


def memory_summary_say(remembering, topic):
    s = MEM.summary()
    if not s["questions"]:
        say = [lesson.memory_empty_say(topic)]
    else:
        names = [n for n in (lesson.memory_body_name(b) for b, _ in s["topics"][:3]) if n]
        say = []
        if names:
            say.append("We've covered " + (", ".join(names[:-1]) + " and " + names[-1] if len(names) > 1 else names[0]) + ".")
        say.append(f"You've asked me {s['questions']} question{'s' if s['questions'] != 1 else ''}.")
        say.append("Your last one was: " + _trim(s["last_question"], 14))
    if not remembering:
        say.append("Memory is paused for this session.")
    return say


# ---------------------------------------------------------------- session
class Session:
    def __init__(self, ws):
        self.ws = ws
        self.audio = bytearray()
        self.task = None
        self.heard = MEM.heard() if MEM else {}            # body id -> passage ids already spoken (kept across visits)
        self.last_body = (MEM.summary()["last_body"] if MEM else None)   # most recent topic, so a bare "tell me more" has a subject
        self.remembering = MEM is not None                 # 'stop remembering' pauses saving for this session
        self.pending_forget = False
        self.recent = []                                   # the last few questions, for follow-ups
        self.last_say = []                                 # the last answer spoken, for "say that again" and "explain that simpler"
        self.explained = {}                                # body id -> how many times its overview was given (for variety)
        self.visited = {t for t in (topics.topic_of(b) for b in self.heard) if t}   # topics covered before (memory) or this visit
        self.loop = asyncio.get_running_loop()

    async def send(self, obj):
        await self.ws.send(json.dumps(obj))

    async def run(self, fn, *a):
        return await self.loop.run_in_executor(POOL, fn, *a)

    def cancel(self):
        if self.task and not self.task.done():
            self.task.cancel()

    async def handle(self, source, selected, topic, home=False, build=None):
        """source: the buffered audio (bytes)."""
        m = {}
        t0 = time.perf_counter()
        try:
            await self.send({"type": "state", "state": "PROCESSING"})
            text = await self.run(stt_blocking, bytes(source), topic.stt_prompt)
            m["stt_s"] = round(time.perf_counter() - t0, 2)
            await self.send({"type": "transcript", "text": text})
            if not text.strip():
                await self.send({"type": "state", "state": "LISTENING"})
                return

            cmd = self.memory_command(text, topic)
            if cmd is not None:
                m["route"] = "memory"
                await self.speak(cmd, m, t0)
                return

            if not home:
                self.visited.add(topic.id)
            reply = lesson.interpret(text, selected, topic, home, self.visited, build)
            m["route"] = reply.matched
            if reply.matched == "greeting" and not home and MEM and lesson.memory_body_name(self.last_body) and MEM.summary()["questions"]:
                reply.say = [f"Welcome back. Last time we looked at {lesson.memory_body_name(self.last_body)}. "
                             "Say tell me more to continue, or ask me anything."]
            if reply.matched == "repeat":
                reply = lesson.Reply(say=self.last_say or ["I haven't said anything yet."], matched="repeat")
            elif reply.matched == "simplify":
                named = topics.find_body(reply.body) if reply.body else None
                src = " ".join(xp.split_sentences(named["summary"]) + named.get("facts", [])[:2]) if named else " ".join(x for x in self.last_say if x not in xp.LEADS)
                if not src.strip():
                    reply = lesson.Reply(say=["I don't have anything to simplify yet. Ask me about a part first."], matched="simplify")
                else:
                    reply = lesson.Reply(say=await self.run(simplify_blocking, src, named), matched="simplify")
            elif reply.matched == "compare":
                reply.say = reply.say + await self.run(contrast_blocking, *reply.compare)
            elif reply.matched == "explain" and reply.body in topic.bodies:   # same question again: a different opener and other facts
                n = self.explained.get(reply.body, 0)
                reply.say = xp.vary_explain(topic.bodies[reply.body], n)
                self.explained[reply.body] = n + 1
            if reply.more:                                 # new information about the current topic
                body = reply.body or (self.last_body if self.last_body in topic.bodies else None) or (selected if selected in topic.bodies else None)
                if not body:
                    reply = lesson.Reply(say=[f"What would you like to hear more about? Name {lesson.with_article(topic.noun)} or click one."], matched="more-no-topic")
                else:
                    say, sources, ids = await self.run(more_blocking, body, self.heard.setdefault(body, set()), topic)
                    self.heard[body].update(ids)
                    if MEM and self.remembering:
                        MEM.add_heard(body, ids)
                    if sources:
                        await self.send({"type": "sources", "items": sources})
                    reply = lesson.Reply(reply.actions, say, matched="more")
                    self.last_body = body
            if KB is not None and topic.id == topics.DEFAULT_TOPIC_ID and reply.weak:   # canned fact matched: use retrieval if it finds something solid
                body = lesson.body_in(lesson._norm(text), topic) or (selected if selected in topic.bodies else None)
                hits = KB.search(text, body=body, k=1, min_score=KB_CONFIDENT)
                if hits:
                    reply.need_llm = True
            if cpu_faq.applies(text, reply, selected, topic):
                hit = await self.run(FAQ.find, text)
                if hit:
                    reply = lesson.Reply(say=list(hit["say"]), matched=f"faq:{hit['id']}")
                    m["route"] = reply.matched
            t1 = time.perf_counter()
            if reply.need_llm:
                actions, say, sources = await self.run(llm_blocking, text, selected, topic, tuple(self.recent), home)
                reply = lesson.Reply([a for a in (reply.actions + actions) if a], say, matched="llm+kb" if sources else "llm")
                if sources:
                    await self.send({"type": "sources", "items": sources})
                m["llm_s"] = round(time.perf_counter() - t1, 2)

            for a in reply.actions:
                if a:
                    await self.send({"type": "action", "name": a["name"], "args": a["args"]})
                    if a["name"] == "select":
                        self.last_body = a["args"]["id"]
            if not reply.actions and selected in topic.bodies and reply.matched != "more":
                self.last_body = selected
            self.recent = (self.recent + [text])[-3:]
            if reply.say and reply.matched != "repeat":
                self.last_say = list(reply.say)
            if MEM and self.remembering:
                MEM.record(self.last_body if lesson.memory_body_name(self.last_body) else None, text, reply.matched)
            await self.speak(reply.say, m, t0)
        except asyncio.CancelledError:
            log.info("interrupted")
            raise
        except Exception as e:
            log.exception("pipeline failed")
            await self.send({"type": "error", "message": str(e)})
            await self.send({"type": "state", "state": "LISTENING"})

    def memory_command(self, text, topic):
        """Voice commands about memory. Returns sentences to speak, or None if the text is not a memory command."""
        t = _mnorm(text)
        has = lambda *ps: any(f" {p} " in t for p in ps)
        pending, self.pending_forget = self.pending_forget, False      # any other utterance cancels a pending 'forget'
        if not MEM:
            return None
        if pending and has(*M_CONFIRM):
            MEM.forget()
            self.heard = {}
            self.last_body = None
            self.recent = []
            return ["Done. I've forgotten everything."]
        if has(*M_FORGET):
            self.pending_forget = True
            return ["This will erase everything I remember. Say, yes forget everything, to confirm."]
        if has(*M_WHAT):
            return memory_summary_say(self.remembering, topic)
        if has(*M_STOP):
            self.remembering = False
            return ["Okay, I won't save anything for the rest of this session."]
        if has(*M_START):
            self.remembering = True
            return ["Okay, I'm remembering again."]
        return None

    async def speak(self, sentences, m, t0):
        if not sentences:
            await self.send({"type": "state", "state": "LISTENING"})
            return
        first = True
        for s in sentences:
            sr, pcm = await self.run(tts_blocking, s)
            if first:
                m["first_audio_s"] = round(time.perf_counter() - t0, 2)
                await self.send({"type": "state", "state": "SPEAKING"})
                await self.send({"type": "audio.start", "sampleRate": sr})
                first = False
            await self.send({"type": "say", "text": s})
            for i in range(0, len(pcm), 32768):
                await self.ws.send(pcm[i:i + 32768])
        await self.send({"type": "audio.end"})
        await self.send({"type": "metrics", **m, "total_s": round(time.perf_counter() - t0, 2)})
        log.info("metrics %s", m)

    async def on_message(self, msg):
        if isinstance(msg, (bytes, bytearray)):
            if len(self.audio) + len(msg) <= MAX_AUDIO_BYTES:
                self.audio += msg
            return
        try:
            d = json.loads(msg)
        except ValueError:
            return
        kind = d.get("type")
        if kind == "interrupt":
            self.cancel()
            self.audio.clear()
        elif kind == "audio.clear":      # client turned the mic off mid-utterance: drop the partial audio only
            self.audio.clear()
        elif kind == "utterance.end":
            data = bytes(self.audio)
            self.audio.clear()
            if len(data) < 16000 * 2 * 0.25:  # under 0.25 s: ignore
                await self.send({"type": "state", "state": "LISTENING"})
                return
            self.cancel()
            self.task = asyncio.create_task(self.handle(data, d.get("selected"), topics.get(d.get("topic")), d.get("topic") == "home", _build(d)))


def _build(d):
    """Ids of the CPU build steps already placed (sent by the browser while Build mode is open), or None."""
    b = d.get("build")
    return [x for x in b if isinstance(x, str)][:20] if isinstance(b, list) else None


async def handler(ws):
    log.info("client connected")
    s = Session(ws)
    await s.send({"type": "ready", "stt": f"{STT_MODEL} ({STT_ENGINE})" if STT else None, "llm": LLM_MODEL})
    try:
        async for msg in ws:
            await s.on_message(msg)
    finally:
        s.cancel()
        log.info("client disconnected")


async def main():
    # warm up so the first real request is not slow
    await asyncio.get_running_loop().run_in_executor(POOL, tts_blocking, "Ready.")
    if STT is not None:
        await asyncio.get_running_loop().run_in_executor(POOL, stt_blocking, b"\x00\x00" * 16000, topics.get(None).stt_prompt)
    async with serve(handler, HOST, PORT, origins=ALLOWED_ORIGINS + [None], max_size=2 ** 22):
        log.info("Gamma voice server on ws://%s:%d  (STT=%s/%s, LLM=%s)", HOST, PORT, STT_MODEL, STT_ENGINE, LLM_MODEL)
        await asyncio.Future()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
