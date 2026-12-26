"""Scripted lesson logic: turns a transcript into actions + spoken text WITHOUT calling an LLM when it can.

Rules handle: commands (select / speed / pause / play / reset), attribute questions (moons, year, day,
distance, size, tilt), "tell me about <body>", and fact lookup. Anything else returns need_llm=True.
All spoken facts come from the lesson JSON, so a small model never improvises teaching content.
"""
import json
import re
from pathlib import Path
from dataclasses import dataclass, field

import topics
from topics import cpu_build
import explain as xp
from topics.base import has as _has

# Actions the server may send to the browser. The time actions only exist for topics with time controls.
# The full list, with arguments, is solar-system/src/data/actions.json (tests keep it, this whitelist and the browser handlers in step).
_ACTION_DATA = json.loads((Path(__file__).resolve().parent.parent / "solar-system" / "src" / "data" / "actions.json").read_text(encoding="utf-8"))["actions"]
ACTIONS = {a["name"] for a in _ACTION_DATA if a["scope"] == "shared"}
TIME_ACTIONS = {a["name"] for a in _ACTION_DATA if a.get("timeControls")}


def _topic(topic):
    return topic if topic is not None else topics.get(None)


def validate_action(name, args, topic=None):
    topic = _topic(topic)
    if name in topic.actions:      # a topic's own actions (its own commands), validated by the topic
        clean = topic.actions[name](args or {})
        return {"name": name, "args": clean} if clean is not None else None
    if name not in ACTIONS or (name in TIME_ACTIONS and not topic.time_controls):
        return None
    args = args or {}
    if name == "topic":      # navigation: the landing ("home") or a built topic; never a topic that has no scene yet
        tid = args.get("id")
        return {"name": name, "args": {"id": tid}} if isinstance(tid, str) and (tid == "home" or tid in topics.registered_ids()) else None
    if name == "select":
        bid = args.get("id")
        return {"name": name, "args": {"id": bid}} if isinstance(bid, str) and bid in topic.bodies else None
    if name == "speed":
        d = args.get("direction")
        return {"name": name, "args": {"direction": d}} if d in ("up", "down") else None
    return {"name": name, "args": {}}


def model_action(intent, topic, home=False):
    """The action a language-model reply asks for, or None. It may not reopen the topic that is already open: that only resets the view."""
    if not isinstance(intent, dict):
        return None
    name = intent.get("action")
    act = validate_action(name, {k: v for k, v in intent.items() if k != "action"}, topic) if isinstance(name, str) else None
    if act and act["name"] == "topic" and act["args"]["id"] == topic.id and not home:
        return None
    return act


@dataclass
class Reply:
    actions: list = field(default_factory=list)
    say: list = field(default_factory=list)   # sentences to speak
    need_llm: bool = False
    matched: str = ""                         # which rule matched (for logs)
    more: bool = False                        # "tell me more": server picks passages not yet spoken
    body: str = ""                            # body the request is about (may be empty)
    compare: tuple = ()                       # (body id, body id) for a comparison: the server adds a grounded contrast sentence
    weak: bool = False                        # canned answer: prefer knowledge-base retrieval if it is confident


def _norm(t):
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s']", " ", t.lower())).strip()


def _spoken_forms(bid, b):
    """Normalized strings that refer to a body: its id (hyphens as spaces), its name and any aliases."""
    forms = {_norm(bid), _norm(b.get("name", ""))} | {_norm(a) for a in b.get("aliases", [])}
    return {f for f in forms if f}


def body_match(t, topic):
    """(id, matched phrase) of the body named in normalized text t, or (None, None). Longer names win ('foo bar' beats 'foo')."""
    cands = sorted(((f, bid) for bid, b in topic.bodies.items() for f in _spoken_forms(bid, b)), key=lambda c: -len(c[0]))
    for form, bid in cands:
        if re.search(r"\b" + re.escape(form) + r"\b", t):
            return bid, form
    return None, None


def body_in(t, topic):
    """Id of the body named in normalized text t, or None."""
    return body_match(t, topic)[0]


STOP = set("the a an of is are to in on and it its what which who how why does do did about me tell can you please this that "
           "there with for as at be by from".split())


def _fact_lookup(t, b, noun=""):
    """Pick the fact sentence sharing the most content words with the question (prefix match: hot ~ hotter)."""
    words = {w for w in t.split() if w not in STOP and w != noun and len(w) > 2}
    best, score = None, 0
    for f in [b["summary"]] + b["facts"]:
        fw = set(_norm(f).split())
        s = sum(1 for w in words if any(x == w or (len(w) >= 3 and (x.startswith(w) or w.startswith(x)) and len(x) >= 3) for x in fw))
        if s > score:
            best, score = f, s
    return best, score


FILLER = set("explain describe teach more show details detail information info lesson "
             "please tell give want like know see look learn".split())


def _remainder(t, topic):
    """Content words left after removing filler, command words and body names (empty => a plain 'tell me about X')."""
    names = {w for bid, b in topic.bodies.items() for f in _spoken_forms(bid, b) for w in f.split()}
    skip = FILLER | topic.filler | {topic.noun}
    return {w for w in t.split() if w not in STOP and w not in skip and w not in names and len(w) > 2}


def _split_sentences(text):
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+(?=[A-Z\"'(\u201c])", text) if s.strip()]


HOME_PHRASES = ("main menu", "start screen", "back to the start", "landing page", "home screen")
NAV_VERBS = ("open", "take me to", "go to", "show me", "switch to", "start", "explore", "visit", "launch", "let's see", "lets see")


def _nav_lead(verbs):
    return r"(?:please )?(?:(?:can you |could you |i want to |i would like to )?(?:" + "|".join(re.escape(v) for v in verbs) + r") )?"


_NAV_LEAD = _nav_lead(NAV_VERBS)
_NAV_LEAD_LOOSE = _nav_lead([v for v in NAV_VERBS if v != "start"])   # 'start the planets' more likely means 'start them moving'


def _nav_target(t):
    """Topic id the text asks to open, else None. The WHOLE utterance must be the command ('open the solar system please',
    'take me to the solar system', or just the main name), so questions that merely mention a topic are not navigation.
    Looser synonyms ('planets') need a verb, and not 'start'; only the main name works bare."""
    for tid, names in topics.NAV.items():
        for i, name in enumerate(names):
            body = r"(?:the )?(?:whole )?" + re.escape(name) + r"(?: please)?"
            if i == 0 and (re.fullmatch(_NAV_LEAD + body, t) or re.fullmatch(r"(?:please )?" + body, t)):
                return tid
            if i > 0 and re.fullmatch(_NAV_LEAD_LOOSE + body, t) and re.search(r"\b(?:" + "|".join(re.escape(v) for v in NAV_VERBS if v != "start") + r")\b", t):
                return tid
    return None


def _topic_names():
    names = [topics.display_name(tid) for tid in topics.NAV]
    return " or the ".join(n for n in names if n)


def interpret(text, selected=None, topic=None, home=False, visited=(), build=None):
    """Turn a transcript into actions + speech. `home` is true while the browser shows the landing (no topic open).
    `visited` are the topic ids already opened (for "what next")."""
    reply = _interpret(text, selected, topic, home, visited, build)
    return _for_landing(reply, _topic(topic)) if home else reply


# Replies that only make sense with a scene on screen. On the landing they either open the topic first or ask for a choice.
_NEEDS_TOPIC = {"pause", "play", "speed-up", "speed-down", "reset", "need-target"}
_SCENE_REPLIES = {"select", "explain", "name-only", "superlative", "why-fact", "more", "fact-lookup"}


def _for_landing(reply, topic):
    if reply.matched in _NEEDS_TOPIC:
        return Reply(say=[f"Pick a topic first: the {_topic_names()}."], matched="need-topic")
    if reply.matched in _SCENE_REPLIES or reply.matched.startswith("attr:"):
        reply.actions = [validate_action("topic", {"id": topic.id}, topic)] + [a for a in reply.actions if a]
    return reply


def _interpret(text, selected, topic, home, visited=(), build=None):
    topic = _topic(topic)
    bodies = topic.bodies
    t = _norm(text)
    if not t:
        return Reply(matched="empty")

    def act(name, args):
        return validate_action(name, args, topic)

    mentioned, mentioned_form = body_match(t, topic)
    target = mentioned or (selected if selected in bodies else None)

    # --- navigation between topics and the landing (works everywhere) ---
    if _has(t, *HOME_PHRASES):
        return Reply([act("topic", {"id": "home"})], ["Going back to the start."], matched="go-home")
    nav = _nav_target(t)
    if nav and (home or "whole" not in t.split()):
        if nav in topics.registered_ids():
            return Reply([act("topic", {"id": nav})], [topics.intro(nav)], matched="open-topic")
        built = " and the ".join(topics.display_name(i) for i in topics.registered_ids() if topics.display_name(i))
        return Reply(say=[f"The {topics.display_name(nav)} isn't ready yet. I can open the {built}."], matched="coming-soon")

    # --- comparing two parts, in any topic ("how is cache different from RAM") ---
    if xp.is_compare(t):
        two = xp.find_two(t)
        if two:
            (a, _), (b, _) = two
            return Reply(say=xp.compare_lines(a, b), compare=(a, b), matched="compare")
    # --- re-explaining: "explain that simpler", "say that again" (the server holds the last answer) ---
    if xp.is_repeat(t):
        return Reply(matched="repeat", body=mentioned or "")
    if xp.is_simpler(t):
        return Reply(matched="simplify", body=mentioned or "")

    # --- CPU build mode ("start building", "place the cooler", "what goes next") ---
    if topic.id == "cpu" and not home:
        res = cpu_build.interpret(t, build)
        if res:
            actions, say, matched = res
            return Reply([a for a in (act(n, args) for n, args in actions) if a], say, matched=matched)

    # --- "the same idea in the CPU" and "what should I see next" ---
    if _has(t, "same idea", "same thing", "like this", "like that", "equivalent", "counterpart"):
        dst = next((tid for tid, names in topics.NAV.items() if any(_has(t, n) for n in names)), None)
        src = "home" if home else topic.id
        if dst and dst != src and dst in topics.registered_ids():
            line = topics.bridge(src, dst) or topics.intro(dst)
            return Reply([act("topic", {"id": dst})], [line], matched="bridge")
    if _has(t, "what next", "what now", "what else can i see", "what should i see", "what should i look at", "what should we look at",
            "what should i explore", "what should we do next", "suggest something", "surprise me"):
        nxt = topics.suggest(set(visited), None if home else topic.id)
        if nxt:
            return Reply(say=[f"You haven't seen the {topics.display_name(nxt)} yet. Say open the {topics.display_name(nxt)} and I'll take you there."], matched="suggest")
        return Reply(say=["You've seen everything I have. Pick any part, or ask me a question."], matched="suggest")

    # --- the topic's own commands (topic-specific actions) ---
    if topic.rules:
        res = topic.rules(t, topic, mentioned, mentioned_form)
        if res:
            actions, say, matched = res
            return Reply([a for a in (act(n, args) for n, args in actions) if a], say, matched=matched)

    # --- playback / speed commands (only topics with time controls) ---
    if topic.time_controls:
        if t in ("stop", "wait", "stop it") or _has(t, "pause", "freeze", "hold on") or (_has(t, "stop") and _has(t, "orbit", "orbits", "moving", "time", "simulation")):
            return Reply([act("pause", {})], ["Paused."], matched="pause")
        if _has(t, "resume", "play", "unpause", "continue", "start again", "keep going"):
            return Reply([act("play", {})], ["Playing."], matched="play")
        if _has(t, "faster", "speed up", "quicker", "hurry"):
            return Reply([act("speed", {"direction": "up"})], ["Faster."], matched="speed-up")
        if _has(t, "slower", "slow down", "slow it"):
            return Reply([act("speed", {"direction": "down"})], ["Slower."], matched="speed-down")
    if _has(t, "reset", "go back", "overview", "zoom out", "show everything", "go home", "start over", *topic.reset_phrases):
        return Reply([act("reset", {})], [topic.reset_say], matched="reset")

    # --- "tell me more": new information, never a replay of the canned overview ---
    if _has(t, "tell me more", "more about", "more on", "anything else", "something else", "what else", "go on",
            "elaborate", "more facts", "more information", "more details", "something more", "another fact", "something new"):
        acts = [act("select", {"id": mentioned})] if mentioned else []
        return Reply(acts, more=True, body=target or "", matched="more")

    # --- greetings / meta ---
    if t in ("hi", "hello", "hey", "hello gamma", "hi gamma", "hey gamma") or t.startswith(("hello ", "hi there", "hey there")):
        if home:
            return Reply(say=[f"Hi, I'm Gamma. Would you like the {_topic_names()}?"], matched="greeting")
        return Reply(say=[topic.greeting], matched="greeting")
    if _has(t, "what can you do", "help", *topic.help_phrases):
        if home:
            return Reply(say=[f"I can open the {_topic_names()}. Just say which one, or tap a button."], matched="help")
        return Reply(say=list(topic.help_say), matched="help")

    # --- superlatives: which planet has the ... ---
    sup = topic.superlative(t)
    if sup:
        b, ans = sup
        return Reply([act("select", {"id": b["id"]})], _split_sentences(ans), matched="superlative")

    # --- "why ..." questions: prefer a strongly matching lesson fact over a generic attribute ---
    if target and _has(t, "why", "because", "reason"):
        f, score = _fact_lookup(t, bodies[target], topic.noun)
        if f and score >= 2:
            acts = [act("select", {"id": target})] if mentioned else []
            return Reply(acts, _split_sentences(f), matched="why-fact", weak=True)

    # --- explain a body ---
    explain = _has(t, "tell me about", "tell me more", "explain", "describe", "what is", "what's", "about", "more about", "teach me")
    # --- attribute question ---
    for kind, keys in topic.attrs:
        if _has(t, *keys):
            if not target:
                return Reply(say=[f"Which {topic.noun} do you mean? Click one or say its name."], matched="need-target")
            ans = topic.attribute_answer(kind, bodies[target])
            if ans is None:      # this body has no such attribute: let the later rules (fact lookup) try
                break
            acts = [act("select", {"id": target})] if mentioned else []
            return Reply(acts, _split_sentences(ans), matched=f"attr:{kind}")

    # --- show / go to a body ---
    if mentioned and _has(t, "show", "go to", "take me", "focus", "open", "select", "zoom", "look at", "visit", "fly"):
        b = bodies[mentioned]
        say = [f"Here is {b['name']}."]
        if explain:
            say = _split_sentences(b["summary"]) + b["facts"]
        return Reply([act("select", {"id": mentioned})], say, matched="select")

    rem = _remainder(t, topic)
    if target and explain and not rem:
        b = bodies[target]
        acts = [act("select", {"id": target})] if mentioned else []
        return Reply(acts, _split_sentences(b["summary"]) + b["facts"], matched="explain", body=target)

    if mentioned and not rem:  # just a body name
        b = bodies[mentioned]
        return Reply([act("select", {"id": mentioned})], _split_sentences(b["summary"]), matched="name-only")

    # --- fact lookup on the selected body ---
    if target:
        f, score = _fact_lookup(t, bodies[target], topic.noun)
        if f:
            return Reply(say=_split_sentences(f), matched="fact-lookup", weak=True)

    return Reply(need_llm=True, matched="llm")


def intent_system_prompt(topic):
    """System prompt for the LLM intent fallback: only this topic's ids and actions are offered."""
    ids = "|".join(topic.bodies)
    parts = [f'{{"action":"select","id":"<{ids}>"}}']
    if topic.time_controls:
        parts += ['{"action":"speed","direction":"up|down"}', '{"action":"pause"}', '{"action":"play"}']
    parts += list(topic.intent_hints)
    ids = ["home"] + topics.registered_ids()
    desc = "; ".join(f"{i} = {topics.DESCRIPTIONS.get(i, topics.display_name(i))}" for i in ids[1:])
    parts += [f'{{"action":"topic","id":"<{"|".join(ids)}>"}}', '{"action":"reset"}', '{"action":"none"}']
    return ("Convert the user request into JSON only. Allowed: " + "; ".join(parts) +
            f". Topic ids: home = the start screen; {desc}. Use topic when the user wants to see, learn or move to a different subject than the open one"
            ". Use none if the request is a question or chat.")


def memory_body_name(body_id):
    """Display name for a remembered body id, whichever topic it belongs to; None if unknown."""
    body = topics.find_body(body_id) if body_id else None
    return body["name"] if body else None


def with_article(noun):
    """'planet' -> 'a planet', 'organ' -> 'an organ'."""
    return ("an " if noun[:1].lower() in "aeiou" else "a ") + noun


def memory_empty_say(topic):
    return f"I don't remember anything yet. Ask me about {with_article(topic.noun)} and I'll keep track."
