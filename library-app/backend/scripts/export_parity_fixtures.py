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


SECTIONS = {"pack": export_pack}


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
