"""Embed every passage and save data/embeddings.npy. Run after fetch_corpus.py."""
import json, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import retrieve

passages = json.loads(retrieve.PASSAGES.read_text(encoding="utf-8"))
lesson = json.loads((retrieve.ROOT.parent / "solar-system" / "src" / "data" / "solar-system.json").read_text(encoding="utf-8"))
names = {b["id"]: b["name"] for b in lesson["bodies"]} | {"moon": "Moon", "solar-system": "Solar System"}
emb = retrieve.Embedder(threads=4)
t0 = time.perf_counter()
vecs = emb.embed([retrieve.passage_text_for_embedding(p, names) for p in passages])
np.save(retrieve.EMBEDS, vecs)
print(f"embedded {len(passages)} passages in {time.perf_counter()-t0:.1f}s -> {retrieve.EMBEDS} {vecs.shape}")
