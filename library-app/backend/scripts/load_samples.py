#!/usr/bin/env python3
"""Load (or clear) the console's sample data into the LOCAL emulators. There is no way to target a real project.

    cd frontend && npx firebase emulators:start --only firestore,auth --project demo-library
    # other terminal (npm run seed:samples does this for you; the free edition needs no Storage emulator):
    FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 GCLOUD_PROJECT=demo-library \\
      python backend/scripts/load_samples.py [--steps accounts,catalog,...] [--clear] [--dry-run]
    # full edition: add EDITION=full FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 PACKS_BUCKET=demo-library.appspot.com (npm run seed:samples:full)

Steps (in order, all idempotent): accounts, catalog, placement, summaries, content, packs, loans.
"""
from __future__ import annotations

import argparse
import json
import os
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from app.samples.content import SeedError  # noqa: E402
from app.samples.steps import STEPS, StepContext, require_emulator, run_step  # noqa: E402


def parse_args(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--steps", default=",".join(STEPS))
    p.add_argument("--clear", action="store_true", help="remove only data tagged as sample, then exit")
    p.add_argument("--dry-run", action="store_true", help="print the plan and write nothing")
    return p.parse_args(argv)


def build_context() -> StepContext:
    from app.cms.firestore_store import FirestoreStore
    from app.packs.publisher import Publisher
    from app.settings import get_settings

    settings = get_settings()
    store = FirestoreStore(settings.gcp_project or os.environ.get("GCLOUD_PROJECT", "demo-library"), True)
    publisher = None
    if settings.edition != "full" or settings.packs_bucket:
        from app.cms.deps import get_pack_storage

        # Free edition: pack bytes go to Firestore documents (no Storage emulator, no bucket). Full edition: the packs bucket.
        publisher = Publisher(store, get_pack_storage(settings, store))
    return StepContext(store, publisher)


def main(argv=None) -> int:
    args = parse_args(argv)
    steps = [s.strip() for s in args.steps.split(",") if s.strip()]
    unknown = [s for s in steps if s not in STEPS]
    if unknown:
        print(f"unknown step(s): {', '.join(unknown)}", file=sys.stderr)
        return 2
    try:
        require_emulator()
        if args.dry_run:
            print(json.dumps({"dryRun": True, "clear": args.clear, "steps": steps}, indent=2))
            return 0
        ctx = build_context()
        if args.clear:
            from app.cms.service import CmsService
            from app.samples.clear import clear_samples

            cms = CmsService(ctx.store, ctx.publisher) if ctx.publisher else None
            print(json.dumps({"cleared": clear_samples(ctx.store, cms)}, indent=2, sort_keys=True))
            return 0
        report = {}
        for s in steps:
            report[s] = run_step(s, ctx)
            print(f"[{s}] {json.dumps(report[s], sort_keys=True, default=str)[:400]}", flush=True)
        return 0
    except SeedError as exc:
        print(f"refusing or failed: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
