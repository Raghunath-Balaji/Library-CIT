"""Search-kind plug-in registry: the contract for the search pack builder (search upgrade) and lanes V6 to V8.

A *kind* turns published content into search docs of one shape:
    {kind, id, title, text, topics: [str], titleId?, parent?}
A lane adds its kind in its own module `app/packs/kinds/vN.py` by listing `SearchKindDef`s in `KINDS`; nothing else is
edited (`all_kinds()` imports v6..v9 itself, ignoring a lane module that does not exist). `kind` is a short lowercase id,
unique app-wide; registering a duplicate raises. A builder gets a `PackSource` (published packs by name, None when absent)
and yields dicts; `build_search_docs` stamps `kind`, validates every doc, drops invalid ones and reports why, and isolates a
builder that raises so one lane cannot break the whole pack.
"""
from __future__ import annotations

import importlib
import re
from dataclasses import dataclass
from typing import Callable, Iterable, Protocol

LANE_MODULES = ("app.packs.kinds.v6", "app.packs.kinds.v7", "app.packs.kinds.v8", "app.packs.kinds.v9")
KIND_RE = re.compile(r"^[a-z][a-z0-9-]*$")
MAX_TEXT = 4000


class PackSource(Protocol):
    def pack(self, name: str) -> list[dict] | None: ...


@dataclass(frozen=True)
class SearchKindDef:
    kind: str
    label: str
    order: int
    build: Callable[[PackSource], Iterable[dict]]


_KINDS: dict[str, SearchKindDef] = {}
_LOADED = False


def register_kind(k: SearchKindDef) -> None:
    if not KIND_RE.match(k.kind):
        raise ValueError(f"invalid search kind id: {k.kind}")
    if k.kind in _KINDS:
        raise ValueError(f"search kind already registered: {k.kind}")
    _KINDS[k.kind] = k


def reset_kinds() -> None:
    """Tests only."""
    global _LOADED
    _KINDS.clear()
    _LOADED = False


def _load_lanes() -> None:
    global _LOADED
    if _LOADED:
        return
    _LOADED = True
    for name in LANE_MODULES:
        try:
            mod = importlib.import_module(name)
        except ModuleNotFoundError as exc:
            if exc.name != name:
                raise
            continue
        for k in getattr(mod, "KINDS", []):
            register_kind(k)


def all_kinds() -> list[SearchKindDef]:
    _load_lanes()
    return sorted(_KINDS.values(), key=lambda k: (k.order, k.kind))


def validate_doc(kind: str, doc: dict) -> list[str]:
    problems = []
    for key in ("id", "title", "text"):
        if not isinstance(doc.get(key), str) or not doc[key].strip():
            problems.append(f"{key} must be a non-empty string")
    if isinstance(doc.get("text"), str) and len(doc["text"]) > MAX_TEXT:
        problems.append(f"text longer than {MAX_TEXT} characters")
    topics = doc.get("topics")
    if not isinstance(topics, list) or not all(isinstance(t, str) for t in topics):
        problems.append("topics must be a list of strings")
    for key in ("titleId", "parent"):
        if key in doc and not isinstance(doc[key], str):
            problems.append(f"{key} must be a string")
    return problems


def build_search_docs(source: PackSource) -> tuple[list[dict], list[str]]:
    docs: list[dict] = []
    problems: list[str] = []
    for k in all_kinds():
        seen: set[str] = set()
        try:
            produced = list(k.build(source))
        except Exception as exc:  # noqa: BLE001 - one lane must not break the pack
            problems.append(f"{k.kind}: builder failed ({type(exc).__name__})")
            continue
        for d in produced:
            d = {**d, "kind": k.kind}
            bad = validate_doc(k.kind, d)
            if not bad and d["id"] in seen:
                bad = ["duplicate id"]
            if bad:
                problems.append(f"{k.kind}/{d.get('id')}: {'; '.join(bad)}")
                continue
            seen.add(d["id"])
            docs.append(d)
    return docs, problems
