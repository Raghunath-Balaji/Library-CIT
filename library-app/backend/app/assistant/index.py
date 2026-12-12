"""Process-wide assistant index over the published packs.

The manifest is checked at most once per `ttl_s` (60 s) per instance. The index is rebuilt only when the version of a
relevant pack changes, so a CMS publish reaches the assistant within about a minute with no separate pipeline.
"""
from __future__ import annotations

import gzip
import json
import logging
import threading
import time
from dataclasses import dataclass, field
from typing import Callable, Protocol

from .corpus import Corpus, build_corpus
from .retrieve import Retriever, make_retriever

log = logging.getLogger("assistant")
NAMES = ("catalog", "content", "chapters", "topics", "hub", "reels", "roadmaps")
MAX_WEEKLY = 8  # newest issues only


def relevant(name: str) -> bool:
    return name in NAMES or (name.startswith("weekly-") and len(name) > 7)


class PackReader(Protocol):
    def signature(self) -> tuple[tuple[str, int], ...]: ...
    def read(self, name: str, v: int) -> dict: ...


def _signature(manifest: dict) -> tuple[tuple[str, int], ...]:
    packs = (manifest or {}).get("packs") or {}
    names = sorted(n for n in packs if relevant(n) and isinstance(packs[n], dict))
    weekly = [n for n in names if n.startswith("weekly-")][-MAX_WEEKLY:]
    keep = [n for n in names if not n.startswith("weekly-")] + weekly
    return tuple(sorted((n, int(packs[n].get("v", 0))) for n in keep))


class StorePackReader:
    """Manifest from `meta/manifest`, pack bytes from the pack storage (gzipped JSON)."""

    def __init__(self, store, storage) -> None:
        self.store, self.storage = store, storage

    def signature(self):
        return _signature(self.store.get("meta", "manifest") or {})

    def read(self, name, v):
        raw = self.storage.read(name, v)
        try:
            raw = gzip.decompress(raw)
        except OSError:
            pass  # already inflated (some storage clients undo Content-Encoding: gzip)
        return json.loads(raw.decode("utf-8"))


class DictPackReader:
    """Packs held in memory (tests and the golden eval)."""

    def __init__(self, packs: dict[str, dict]) -> None:
        self.packs = dict(packs)
        self.versions = {n: 1 for n in packs}
        self.manifest_reads = 0
        self.broken: set[str] = set()

    def publish(self, name: str, pack: dict) -> None:
        self.packs[name] = pack
        self.versions[name] = self.versions.get(name, 0) + 1

    def signature(self):
        self.manifest_reads += 1
        return _signature({"packs": {n: {"v": v} for n, v in self.versions.items()}})

    def read(self, name, v):
        if name in self.broken:
            raise RuntimeError("unreadable")
        return self.packs[name]


@dataclass
class AssistantIndex:
    corpus: Corpus
    retriever: Retriever
    signature: tuple = ()
    skipped: list[str] = field(default_factory=list)


def build_index(reader: PackReader, sig: tuple) -> AssistantIndex:
    packs: dict[str, dict] = {}
    skipped: list[str] = []
    for name, v in sig:
        try:
            packs[name] = reader.read(name, v)
        except Exception as exc:  # noqa: BLE001 - one unreadable pack must not take the assistant down
            skipped.append(name)
            log.warning("assistant pack skipped name=%s error=%s", name, type(exc).__name__)
    corpus = build_corpus(packs)
    return AssistantIndex(corpus, make_retriever(corpus), sig, skipped)


class IndexHolder:
    def __init__(self, reader: PackReader, ttl_s: float = 60.0, clock: Callable[[], float] = time.monotonic) -> None:
        self.reader, self.ttl, self.clock = reader, ttl_s, clock
        self._index: AssistantIndex | None = None
        self._checked = -1e18
        self._lock = threading.Lock()
        self._builds = 0
        self._build_ms = 0

    def invalidate(self) -> None:
        with self._lock:
            self._checked = -1e18

    def get(self) -> AssistantIndex:
        with self._lock:
            now = self.clock()
            if self._index is not None and now - self._checked < self.ttl:
                return self._index
            sig = self.reader.signature()
            self._checked = now
            if self._index is None or sig != self._index.signature:
                t0 = time.perf_counter()
                self._index = build_index(self.reader, sig)
                self._builds += 1
                self._build_ms = int((time.perf_counter() - t0) * 1000)
                log.info("assistant index built docs=%d ms=%d", len(self._index.corpus.docs), self._build_ms)
            return self._index

    def stats(self) -> dict:
        idx = self._index
        return {"builds": self._builds, "buildMs": self._build_ms, "docs": len(idx.corpus.docs) if idx else 0,
                "titles": len(idx.corpus.titles) if idx else 0,
                "packs": [f"{n} v{v}" for n, v in idx.signature] if idx else [], "skipped": idx.skipped if idx else []}
