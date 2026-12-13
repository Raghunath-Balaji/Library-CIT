#!/usr/bin/env python3
"""Read-only V4 measurement on the real inputs (data/CIT_Library_Organized.xlsx, data/books.json).

Works entirely in memory (a counting MemoryStore and MemoryPackStorage): it never connects to Firestore or any
project and writes nothing to disk. Prints a JSON report: raw and gzipped size of every pack, topic coverage, and
the number of store reads/writes for one import and one publish.

    python backend/scripts/measure_v4.py [--xlsx PATH] [--books-json PATH]
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys
from collections import Counter

HERE = pathlib.Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1]))

from app.catalog.importer import build_documents, read_workbook  # noqa: E402
from app.catalog.plan import apply_plan, plan_writes  # noqa: E402
from app.cms.books_json import import_books_json  # noqa: E402
from app.cms.service import CmsService  # noqa: E402
from app.cms.store import MemoryStore  # noqa: E402
from app.packs.publisher import MemoryPackStorage, Publisher  # noqa: E402
from app.packs.rebuild import build_named_pack  # noqa: E402
from app.topics.tagger import tag_title  # noqa: E402
from app.topics.vocab import load_vocab  # noqa: E402

REPO = HERE.parents[3]
ROOT = HERE.parents[2]


class CountingStore(MemoryStore):
    """MemoryStore that counts document reads the way Firestore bills them (one per document returned)."""

    def __init__(self) -> None:
        super().__init__()
        self.reads = 0

    def get(self, col, id):
        d = super().get(col, id)
        self.reads += 1
        return d

    def get_many(self, col, ids):
        out = super().get_many(col, ids)
        self.reads += len(out)
        return out

    def list(self, col, **kw):
        out = super().list(col, **kw)
        self.reads += len(out)
        return out

    def list_ids(self, col):
        out = super().list_ids(col)
        self.reads += len(out)
        return out


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--xlsx", default=str(REPO / "data" / "CIT_Library_Organized.xlsx"))
    p.add_argument("--books-json", default=str(REPO / "data" / "books.json"))
    args = p.parse_args(argv)

    books = json.loads(pathlib.Path(args.books_json).read_text(encoding="utf-8"))
    store, storage = CountingStore(), MemoryPackStorage()
    pub = Publisher(store, storage)
    known_ids: set[str] = set()
    svc = CmsService(store, pub, lambda: known_ids, lambda: "2026-12-12T00:00:00Z")

    docs = build_documents(read_workbook(args.xlsx), {b["title_id"] for b in books})
    apply_plan(store, plan_writes(docs, None))
    known_ids.update(store.data.get("titles", {}))  # the real service reads these from the published catalog pack, not per row
    report: dict = {"titles": len(store.data.get("titles", {}))}

    store.reads = store.writes = 0
    res = import_books_json(svc, books, mode="publish", actor="measure")
    report["importBooksJson"] = {"created": len(res.created), "published": len(res.published), "rejected": len(res.rejected),
                                 "storeReads": store.reads, "storeWrites": store.writes}
    to_review = [d["id"] for d in store.list("titleContent") if d.get("status") == "needs_review"]
    store.reads = store.writes = 0
    svc.approve("titleContent", to_review, "measure")
    report["approve"] = {"count": len(to_review), "storeReads": store.reads, "storeWrites": store.writes}

    vocab = load_vocab(ROOT / "seed" / "topics" / "topics.csv")
    for slug, t in vocab.topics.items() if hasattr(vocab, "topics") else []:
        store.set("topics", slug, {"slug": slug, "name": t.name, "status": "published", "version": 1})
    content = {c["id"]: c for c in store.list("titleContent")}
    by_source, tagged = Counter(), 0
    for t in store.list("titles"):
        new = tag_title(t, content.get(t["id"]), vocab, existing=[], removed=set())
        by_source.update(e["source"] for e in new)
        tagged += bool(new)
        store.set("titles", t["id"], {"topics": new}, merge=True)
    report["tagging"] = {"tagged": tagged, "tagsBySource": dict(by_source), "vocabulary": len(getattr(vocab, "topics", {}))}

    store.reads = store.writes = 0
    pub.mark_dirty(["catalog"])
    out = pub.publish_pending(lambda n: build_named_pack(n, store))
    report["publishCatalog"] = {"storeReads": store.reads, "storeWrites": store.writes, "versions": [dict(o) for o in out]}
    sizes = {}
    for name in ("content", "chapters", "topics", "hub", "catalog"):
        pack = build_named_pack(name, store)
        r = pub.publish_pack(name, pack)
        sizes[name] = {"rows": r["rows"], "rawBytes": r["bytes"], "gzipBytes": r["gz"]}
    report["packs"] = sizes
    print(json.dumps(report, indent=1, sort_keys=True, default=str))
    return 0


if __name__ == "__main__":
    sys.exit(main())
