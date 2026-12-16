"""Local semantic search over the NASA + Wikipedia passages (all-MiniLM-L6-v2 int8 on onnxruntime, numpy cosine)."""
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

ROOT = Path(__file__).resolve().parent.parent
MODEL_DIR = ROOT / "models" / "minilm"
PASSAGES = ROOT / "data" / "passages.json"
EMBEDS = ROOT / "data" / "embeddings.npy"


class Embedder:
    def __init__(self, threads=2):
        so = ort.SessionOptions(); so.intra_op_num_threads = threads
        self.sess = ort.InferenceSession(str(MODEL_DIR / "onnx" / "model_int8.onnx"), so, providers=["CPUExecutionProvider"])
        self.names = {i.name for i in self.sess.get_inputs()}
        self.tok = Tokenizer.from_file(str(MODEL_DIR / "tokenizer.json"))
        self.tok.enable_truncation(max_length=256)
        self.tok.enable_padding()

    def embed(self, texts, batch=32):
        out = []
        for i in range(0, len(texts), batch):
            enc = self.tok.encode_batch(texts[i:i + batch])
            ids = np.array([e.ids for e in enc], dtype=np.int64)
            mask = np.array([e.attention_mask for e in enc], dtype=np.int64)
            feed = {"input_ids": ids, "attention_mask": mask}
            if "token_type_ids" in self.names:
                feed["token_type_ids"] = np.zeros_like(ids)
            hid = self.sess.run(None, feed)[0]                          # (b, seq, 384)
            m = mask[..., None].astype(np.float32)
            v = (hid * m).sum(1) / np.maximum(m.sum(1), 1e-9)           # mean pooling
            out.append(v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9))
        return np.vstack(out).astype(np.float32)


def passage_text_for_embedding(p, names):
    return f"{names.get(p['body'], p['body'])}. {p['text']}"


class KnowledgeBase:
    def __init__(self):
        self.passages = json.loads(PASSAGES.read_text(encoding="utf-8"))
        self.emb = np.load(EMBEDS)
        assert len(self.emb) == len(self.passages), "index out of date: run knowledge/build_index.py"
        self.embedder = Embedder()
        self.bodies = np.array([p["body"] for p in self.passages])

    def search(self, query, body=None, k=3, min_score=0.0, exclude=()):
        """Top-k passages for the question. `body` restricts the search to one body's passages when given."""
        q = self.embedder.embed([query])[0]
        scores = self.emb @ q
        if body:
            scores = np.where(self.bodies == body, scores, -1.0)
        if exclude:
            scores = scores.copy(); scores[list(exclude)] = -1.0     # passages already spoken
        order = np.argsort(-scores)
        picked, seen_prefix = [], set()
        for i in order:
            if scores[i] < min_score or len(picked) >= k:
                break
            key = self.passages[i]["text"][:60]
            if key in seen_prefix:
                continue
            seen_prefix.add(key)
            picked.append((float(scores[i]), self.passages[i]))
        return picked
