#!/usr/bin/env python3
"""Export shared parity fixtures (Python is the reference; the TS ports are tested against these files).

    python backend/scripts/export_parity_fixtures.py [--only pack] [--out seed/fixtures/parity]

Each section writes one deterministic JSON file. Pure computation, no network, no Firebase.
"""
from __future__ import annotations

import argparse
import base64
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1]))

from app.packs.builder import encode_pack  # noqa: E402

OUT = HERE.parents[2] / "seed" / "fixtures" / "parity"


def b64(b: bytes) -> str:
    return base64.b64encode(b).decode("ascii")


def export_pack(out: pathlib.Path) -> None:
    """A pack encoded exactly as the publisher does, split like FirestorePackStorage chunks it."""
    pack = {"name": "hub", "rows": [{"id": f"r{i}", "title": f"Zażółć gęślą jaźń {i} ☃ \U0001F4DA தமிழ்"} for i in range(40)]}
    blob = encode_pack(pack)
    chunk = max(1, len(blob.gz) // 3 + 1)
    parts = [blob.gz[i:i + chunk] for i in range(0, len(blob.gz), chunk)]
    data = {"raw": blob.raw.decode("utf-8"), "sha256": blob.sha256, "gz": b64(blob.gz), "parts": [b64(p) for p in parts]}
    (out / "pack.json").write_text(json.dumps(data, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")


def export_renewal(out: pathlib.Path) -> None:
    """plan_renewal over a grid of loans, dates and rules (error code or the three fields the free client writes)."""
    from datetime import date

    from app.ops.core import OpsRules, RenewError, plan_renewal

    today = date(2026, 12, 12)
    rules_docs = [None, {"renewalDays": 7}, {"maxRenewals": 2, "renewalDays": 30}, {"renewalDays": 999}, {"maxRenewals": 0}]
    loans = [
        {"id": "ok", "studentUid": "u1", "status": "active", "dueAt": "2026-12-15", "renewals": 0},
        {"id": "due-today", "studentUid": "u1", "status": "active", "dueAt": "2026-12-12", "renewals": 0},
        {"id": "overdue", "studentUid": "u1", "status": "active", "dueAt": "2026-12-11", "renewals": 0},
        {"id": "renewed", "studentUid": "u1", "status": "active", "dueAt": "2026-12-20", "renewals": 1},
        {"id": "twice-ok", "studentUid": "u1", "status": "active", "dueAt": "2026-12-20", "renewals": 2},
        {"id": "other", "studentUid": "u2", "status": "active", "dueAt": "2026-12-15", "renewals": 0},
        {"id": "returned", "studentUid": "u1", "status": "returned", "dueAt": "2026-12-15", "renewals": 0},
        {"id": "pending-return", "studentUid": "u1", "status": "return_pending", "dueAt": "2026-12-15", "renewals": 0},
        {"id": "old-display", "studentUid": "u1", "status": "active", "dueDate": "Dec 14, 2026", "renewals": 0},
        {"id": "no-date", "studentUid": "u1", "status": "active", "renewals": 0},
        {"id": "year-end", "studentUid": "u1", "status": "active", "dueAt": "2026-12-31", "renewals": 0},
        {"id": "leap", "studentUid": "u1", "status": "active", "dueAt": "2028-02-20", "renewals": 0},
    ]
    cases = []
    for ri, rd in enumerate(rules_docs):
        rules = OpsRules.from_doc(rd)
        for loan in loans:
            for pending in (False, True):
                row = {"rules": rd, "loan": {k: v for k, v in loan.items() if k != "id"}, "uid": "u1", "today": today.isoformat(), "pending": pending,
                       "name": f"{loan['id']}/rules{ri}/pending={pending}"}
                try:
                    p = plan_renewal({k: v for k, v in loan.items() if k != "id"}, "u1", today, rules, pending)
                    row["expect"] = {"dueAt": p["dueAt"], "dueDate": p["dueDate"], "renewals": p["renewals"]}
                except RenewError as e:
                    row["expect"] = {"error": e.code}
                cases.append(row)
    (out / "renewal.json").write_text(json.dumps({"cases": cases}, indent=1, sort_keys=True) + "\n", encoding="utf-8")


SECTIONS = {"pack": export_pack, "renewal": export_renewal}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--only", choices=sorted(SECTIONS))
    ap.add_argument("--out", default=str(OUT))
    a = ap.parse_args(argv)
    out = pathlib.Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    for name, fn in SECTIONS.items():
        if a.only in (None, name):
            fn(out)
            print(f"wrote {name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
