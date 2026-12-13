#!/usr/bin/env python3
"""Throttled, resumable first load of the real catalog into a Spark-plan project (free edition, design 2.3).

Everything is computed offline in memory (catalog, final placement, topic vocabulary and tags), merged so that every document is
written exactly once, and written in order: titles, copies by department, availability, shelf and config documents, location
events, topics, placement run. A run stops cleanly at the daily write cap and a rerun resumes from the local checkpoint.

    # preview (touches nothing, prints the number of writes and the days it needs):
    python backend/scripts/first_load.py --dry-run
    # emulator (needs FIRESTORE_EMULATOR_HOST):
    python backend/scripts/first_load.py --fresh
    # a real project (two explicit flags, never implied, never a demo- project, no emulator host):
    python backend/scripts/first_load.py --fresh --max-writes-per-day 18000 --target project --project P --confirm-project P

`--fresh` skips every existence read (the project is new): the only read is meta/firstLoad. Without it each batch is compared with
what is stored and unchanged documents are not written. The checkpoint (first-load-out/checkpoint.json, never committed) records the
plan sha, the next operation and the writes done today; meta/firstLoad mirrors it once per batch (and is counted in the cap).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import pathlib
import sys
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

HERE = pathlib.Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1]))
sys.path.insert(0, str(HERE.parent))

import import_catalog as ic  # noqa: E402
import seed_placement as sp  # noqa: E402
from app.catalog.plan import BATCH, _changed  # noqa: E402
from app.shelf.config import load_config  # noqa: E402
from app.topics.tagger import tag_title  # noqa: E402
from app.topics.vocab import load_vocab, validate_vocab  # noqa: E402

ROOT = HERE.parents[2]
DEFAULT_OUT = ROOT / "first-load-out"
DEFAULT_VOCAB = ROOT / "seed" / "topics" / "topics.csv"
PRE_LAUNCH_CAP, POST_LAUNCH_CAP = 18_000, 8_000
QUOTA_TZ = ZoneInfo("America/Los_Angeles")  # the Spark daily quota resets at midnight Pacific
IST = ZoneInfo("Asia/Kolkata")


def parse_args(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--xlsx", default=str(ic.DEFAULT_XLSX))
    p.add_argument("--books-json", default=str(ic.DEFAULT_BOOKS_JSON))
    p.add_argument("--config", default=str(sp.DEFAULT_CONFIG))
    p.add_argument("--vocab", default=str(DEFAULT_VOCAB))
    p.add_argument("--from-csv", help="reviewed placement CSV (default: the planned placement)")
    p.add_argument("--out", default=str(DEFAULT_OUT))
    p.add_argument("--max-writes-per-day", type=int, default=PRE_LAUNCH_CAP, help=f"default {PRE_LAUNCH_CAP}; use {POST_LAUNCH_CAP} after launch")
    p.add_argument("--fresh", action="store_true", help="new project: no existence reads")
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--now", help="ISO timestamp stored in the load (default: from the checkpoint, else the current time)")
    p.add_argument("--target", choices=["emulator", "project"], default=None)
    p.add_argument("--project")
    p.add_argument("--confirm-project")
    return p.parse_args(argv)


# ---- the offline plan -------------------------------------------------------------------------------------------------------
class Collector:
    """A write port that collects instead of writing, so the existing placement logic builds its documents against an empty project."""

    def __init__(self) -> None:
        self.ops: list = []

    def get_many(self, col, ids):
        return {}

    def commit(self, ops):
        self.ops += ops


def build_ops(args, now: str) -> list:
    """The complete ordered list of (collection, id, data, merge) writes. Pure: nothing is read from or written to Firestore."""
    summary_ids = set()
    if args.books_json and pathlib.Path(args.books_json).exists():
        summary_ids = {b["title_id"] for b in json.loads(pathlib.Path(args.books_json).read_text())}
    docs = ic.build_documents(ic.read_workbook(args.xlsx), summary_ids)
    cfg = load_config(args.config)
    pargs = argparse.Namespace(xlsx=args.xlsx, from_csv=args.from_csv)
    _rows, assign, ranges, summary, _rep, by_id = sp.make_plan(pargs, cfg)
    run_id = sp.run_id_for(assign, None)
    col = Collector()
    sp.apply_to_db(col, cfg, assign, ranges, by_id, run_id, args.from_csv or "first-load", summary, now=now)

    copies = {cid: dict(c) for cid, c in docs.copies.items()}
    titles = {tid: dict(t) for tid, t in docs.titles.items()}
    rest = []
    for c, doc_id, data, _merge in col.ops:
        if c == "books":
            copies[doc_id].update(data)
        elif c == "titles":
            titles[doc_id].update(data)
        else:
            rest.append((c, doc_id, data))

    vocab = load_vocab(args.vocab)
    errs = validate_vocab(vocab)
    if errs:
        sys.exit("vocabulary invalid: " + "; ".join(errs[:5]))
    for tid, t in titles.items():
        tags = tag_title(t, None, vocab, existing=[], removed=set())
        if tags:
            t["topics"] = tags

    ops: list = [("titles", tid, titles[tid], True) for tid in sorted(titles)]
    for cid in sorted(copies, key=lambda i: (copies[i].get("department") or "", i)):
        ops.append(("books", cid, copies[cid], False))
    ops += [("availability", slug, a, False) for slug, a in sorted(docs.availability.items())]
    ops.append(("meta", "accession", {"next": docs.max_acc_no + 1}, False))
    order = {"shelves": 0, "config": 1, "shelfModel": 2, "locationEvents": 3, "placementRuns": 5}
    ops += [(c, i, d, False) for c, i, d in sorted(rest, key=lambda r: (order.get(r[0], 4), r[1]))]
    ops += [("topics", t.slug, {"slug": t.slug, "name": t.name, "aliases": list(t.aliases), "parent": t.parent,
                                "ddcPrefixes": list(t.ddc_prefixes), "status": "published", "version": 1}, False)
            for t in sorted(vocab.topics.values(), key=lambda t: t.slug)]
    return ops


def op_sha(op) -> str:
    return hashlib.sha256(json.dumps([op[0], op[1], op[2], op[3]], sort_keys=True, separators=(",", ":"), default=str).encode()).hexdigest()


def plan_sha(ops: list) -> str:
    h = hashlib.sha256()
    for op in ops:
        h.update(op_sha(op).encode())
    return h.hexdigest()[:16]


# ---- the throttled run ------------------------------------------------------------------------------------------------------
def quota_day(now: datetime) -> str:
    return now.astimezone(QUOTA_TZ).date().isoformat()


def next_reset_ist(now: datetime) -> str:
    local = now.astimezone(QUOTA_TZ)
    reset = datetime.combine(local.date() + timedelta(days=1), datetime.min.time(), tzinfo=QUOTA_TZ)
    return reset.astimezone(IST).strftime("%Y-%m-%d %H:%M IST")


def _read_checkpoint(path: pathlib.Path) -> dict | None:
    return json.loads(path.read_text()) if path.exists() else None


def _write_checkpoint(path: pathlib.Path, cp: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(cp, sort_keys=True))
    os.replace(tmp, path)


def drop_unchanged(port, batch: list) -> list:
    """Existing-project mode: keep only the operations whose document differs from what is stored."""
    out = []
    by_col: dict = {}
    for op in batch:
        by_col.setdefault(op[0], []).append(op)
    for col, ops in by_col.items():
        have = port.get_many(col, [o[1] for o in ops])
        out += [o for o in ops if _changed(have.get(o[1]), o[2])]
    return sorted(out, key=lambda o: batch.index(o))


def run(ops: list, port, *, cap: int, fresh: bool, checkpoint: pathlib.Path, now: datetime, now_iso: str, batch_size: int = BATCH) -> dict:
    sha = plan_sha(ops)
    day = quota_day(now)
    cp = _read_checkpoint(checkpoint)
    reads = 0
    remote = port.get_many("meta", ["firstLoad"]).get("firstLoad")  # the only read of a fresh load
    reads += 1
    if cp and cp["planSha"] != sha:
        sys.exit(f"refusing to run: the plan changed since the checkpoint ({cp['planSha']} != {sha}); do not mix two plans")
    if remote and remote.get("planSha") != sha:
        sys.exit(f"refusing to run: meta/firstLoad belongs to another plan ({remote.get('planSha')} != {sha})")
    if cp is None:
        cp = {"planSha": sha, "next": int((remote or {}).get("written", 0)), "day": day, "writes": 0, "now": now_iso, "total": len(ops), "shas": {}}
    if cp["day"] != day:
        cp["day"], cp["writes"] = day, 0
    written = 0
    stopped = False
    while cp["next"] < len(ops):
        room = cap - cp["writes"] - 1  # one write is reserved for the meta/firstLoad mirror of this batch
        if room <= 0:
            stopped = True
            break
        batch = ops[cp["next"]:cp["next"] + min(batch_size - 1, room)]
        to_write = batch
        if not fresh:
            to_write = drop_unchanged(port, batch)
            reads += len(batch)
        done_idx = cp["next"] + len(batch)
        mirror = {"planSha": sha, "written": done_idx, "day": day, "done": done_idx >= len(ops), "total": len(ops), "now": now_iso}
        port.commit(to_write + [("meta", "firstLoad", mirror, False)])
        written += len(to_write) + 1
        cp["writes"] += len(to_write) + 1
        for op in to_write:
            cp["shas"][f"{op[0]}/{op[1]}"] = op_sha(op)[:10]
        cp["next"] = done_idx
        _write_checkpoint(checkpoint, cp)
    _write_checkpoint(checkpoint, cp)
    out = {"planSha": sha, "ops": len(ops), "next": cp["next"], "done": cp["next"] >= len(ops), "writesThisRun": written,
           "writesToday": cp["writes"], "cap": cap, "reads": reads, "day": day, "fresh": fresh}
    if stopped:
        out["resumeAfter"] = next_reset_ist(now)
        print(f"stopped at the daily cap of {cap} writes; resume after {out['resumeAfter']}", file=sys.stderr)
    return out


def main(argv=None) -> int:
    args = parse_args(argv)
    out_dir = pathlib.Path(args.out)
    checkpoint = out_dir / "checkpoint.json"
    prior = _read_checkpoint(checkpoint)
    now_iso = args.now or (prior or {}).get("now") or datetime.now(timezone.utc).isoformat(timespec="seconds")
    ops = build_ops(args, now_iso)
    if args.dry_run:
        days = -(-len(ops) // (args.max_writes_per_day - 1))
        print(json.dumps({"dryRun": True, "ops": len(ops), "planSha": plan_sha(ops), "daysAtCap": days, "cap": args.max_writes_per_day,
                          "byCollection": {c: sum(1 for o in ops if o[0] == c) for c in sorted({o[0] for o in ops})}}, indent=2, sort_keys=True))
        return 0
    ic.guard_target(args, os.environ)
    emulator = (args.target or "emulator") == "emulator"
    project = os.environ.get("GCLOUD_PROJECT", "demo-library") if emulator else args.project
    port = ic.FirestorePort(project, emulator)
    print(json.dumps(run(ops, port, cap=args.max_writes_per_day, fresh=args.fresh, checkpoint=checkpoint,
                         now=datetime.now(timezone.utc), now_iso=now_iso), indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
