"""Text vectors for comparing names by meaning, and nearest-neighbour search over them.

Two ways to make the vectors:

- "model": a multilingual sentence-embedding model run locally through fastembed
  (downloads the model on first use). This is what the published map uses.
- "hash": hashed character trigrams. Needs no download and only sees spelling, so it
  is for tests and for machines that cannot fetch the model.

Vectors are stored as float16 and always used in that precision, so a vector read
from the cache and a freshly computed one give the same map.
"""

import hashlib
import zlib
from collections.abc import Callable, Sequence

import numpy as np

MODEL = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
HASH = "hash-trigram-1024"
_HASH_DIM = 1024

Embedder = Callable[[Sequence[str]], np.ndarray]


def text_key(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:32]


def _hash_vectors(texts: Sequence[str]) -> np.ndarray:
    out = np.zeros((len(texts), _HASH_DIM), dtype=np.float32)
    for i, text in enumerate(texts):
        padded = f"  {text.lower()} "
        for j in range(len(padded) - 2):
            h = zlib.crc32(padded[j : j + 3].encode("utf-8"))
            out[i, h % _HASH_DIM] += 1.0 if h & 0x80000000 else -1.0
    return out


def _model_vectors(texts: Sequence[str]) -> np.ndarray:
    from fastembed import TextEmbedding

    model = TextEmbedding(MODEL)
    return np.array(list(model.embed(list(texts), batch_size=256)), dtype=np.float32)


def _unit(matrix: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(matrix, axis=1, keepdims=True)
    return matrix / np.where(norms == 0, 1.0, norms)


class Vectors:
    """Gives unit vectors for texts, computing only the ones not yet in the cache."""

    def __init__(self, name: str = MODEL, cache: dict[str, bytes] | None = None):
        if name not in (MODEL, HASH):
            raise ValueError(f"unknown vector model: {name!r}")
        self.name = name
        self.cache: dict[str, bytes] = cache if cache is not None else {}
        self.new: dict[str, bytes] = {}  # entries added since the cache was loaded
        self._compute = _model_vectors if name == MODEL else _hash_vectors

    def __call__(self, texts: Sequence[str]) -> np.ndarray:
        keys = [text_key(t) for t in texts]
        missing = sorted({(k, t) for k, t in zip(keys, texts) if k not in self.cache})
        if missing:
            computed = _unit(self._compute([t for _, t in missing])).astype(np.float16)
            for (key, _), row in zip(missing, computed):
                self.cache[key] = self.new[key] = row.tobytes()
        if not keys:
            return np.zeros((0, 1), dtype=np.float32)
        matrix = np.stack([np.frombuffer(self.cache[k], dtype=np.float16) for k in keys]).astype(np.float32)
        return _unit(matrix)


def top_k(queries: np.ndarray, items: np.ndarray, k: int, skip_same_index: bool = False):
    """For each query row, the indexes and cosine scores of its k nearest item rows, best first.

    Ties are broken by the lower index, so the result does not depend on the machine.
    """
    k = min(k, items.shape[0] - (1 if skip_same_index else 0))
    indexes = np.zeros((queries.shape[0], max(k, 0)), dtype=np.int64)
    scores = np.zeros((queries.shape[0], max(k, 0)), dtype=np.float32)
    if k <= 0:
        return indexes, scores
    for start in range(0, queries.shape[0], 1024):
        block = np.round(queries[start : start + 1024] @ items.T, 4)
        if skip_same_index:
            rows = np.arange(block.shape[0])
            block[rows, rows + start] = -2.0
        order = np.argsort(-block, axis=1, kind="stable")[:, :k]
        indexes[start : start + block.shape[0]] = order
        scores[start : start + block.shape[0]] = np.take_along_axis(block, order, axis=1)
    return indexes, scores
