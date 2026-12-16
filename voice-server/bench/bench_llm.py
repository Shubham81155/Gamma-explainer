"""Ollama small-model benchmark: time to first token, tokens/s, grounded-answer check, JSON action reliability."""
import sys, json, time, urllib.request

HOST = 'http://localhost:11434'
FACTS = ("Venus: surface temperature about 465 C, hotter than Mercury. It spins backwards (retrograde), "
         "so the Sun rises in the west. A day on Venus is longer than its year.")
SYSTEM = ("You are Aether, a friendly teaching assistant. Answer in at most two short sentences, "
          "using only the facts provided. If the facts do not contain the answer, say you are not sure.")

def chat(model, messages, fmt=None, num_predict=120):
    body = {'model': model, 'messages': messages, 'stream': True, 'options': {'num_predict': num_predict, 'temperature': 0.2}}
    if fmt: body['format'] = fmt
    req = urllib.request.Request(HOST + '/api/chat', json.dumps(body).encode(), {'Content-Type': 'application/json'})
    t0 = time.perf_counter(); first = None; text = ''; n = 0
    with urllib.request.urlopen(req, timeout=300) as r:
        for line in r:
            d = json.loads(line)
            piece = d.get('message', {}).get('content', '')
            if piece and first is None: first = time.perf_counter() - t0
            text += piece
            if d.get('done'): n = d.get('eval_count', 0); ev = d.get('eval_duration', 1) / 1e9
    return text, first, (n / ev if n else 0), time.perf_counter() - t0

ACTIONS = [
    ("Show me Saturn.", {'action': 'select', 'id': 'saturn'}),
    ("Take me to Mars please.", {'action': 'select', 'id': 'mars'}),
    ("Make it go faster.", {'action': 'speed', 'direction': 'up'}),
    ("Pause the simulation.", {'action': 'pause'}),
]
ASYS = ('Convert the user request into JSON only. Allowed: {"action":"select","id":"<planet id>"} where id is one of '
        'mercury,venus,earth,mars,jupiter,saturn,uranus,neptune,sun; {"action":"speed","direction":"up|down"}; {"action":"pause"}; {"action":"none"}.')

for model in sys.argv[1:]:
    print(f'\n=== {model}')
    chat(model, [{'role': 'user', 'content': 'hi'}], num_predict=4)  # warm-up (loads model)
    text, first, tps, total = chat(model, [{'role': 'system', 'content': SYSTEM + '\nFacts: ' + FACTS},
                                          {'role': 'user', 'content': 'Why is Venus so hot, and which way does it spin?'}])
    print(f'grounded answer: first_token={first:.2f}s  {tps:.1f} tok/s  total={total:.1f}s\n  -> {text.strip()}')
    text, *_ = chat(model, [{'role': 'system', 'content': SYSTEM + '\nFacts: ' + FACTS},
                            {'role': 'user', 'content': 'How many moons does Venus have?'}])
    print(f'unknown-fact test (should admit not sure): {text.strip()}')
    ok = 0
    for q, want in ACTIONS:
        out, *_ = chat(model, [{'role': 'system', 'content': ASYS}, {'role': 'user', 'content': q}], fmt='json', num_predict=60)
        try: good = json.loads(out) == want
        except Exception: good = False
        ok += good; print(f'  action {"OK " if good else "BAD"} {q!r} -> {out.strip()}')
    print(f'JSON action accuracy: {ok}/{len(ACTIONS)}')
