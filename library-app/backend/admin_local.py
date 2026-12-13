#!/usr/bin/env python3
"""Admin local: the library admin tool, run on the owner's computer (free edition, no cloud server).

    python backend/admin_local.py serve [--web-dir frontend/dist-admin] [--port 8000]
    python backend/admin_local.py run-due | publish-pending | recompute-roadmaps | shelf-model | weekly-draft-offline

It is the same FastAPI code as the paid Cloud Run API, reduced to the admin and dev routes, bound to 127.0.0.1 only,
writing packs into Firestore documents. It talks to Firestore with the Admin SDK: the emulator
(FIRESTORE_EMULATOR_HOST) by default, or a real project only with --target project --project P --confirm-project P
and a service-account key in GOOGLE_APPLICATION_CREDENTIALS (a path outside the repo). The full edition is refused.
Run ONE admin tool at a time (the pack manifest lock is in-process).
"""
from __future__ import annotations

import argparse
import json
import os
import pathlib
import sys
from datetime import datetime, timezone

HERE = pathlib.Path(__file__).resolve()
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parent / "scripts"))

LOOPBACK = ("127.0.0.1", "localhost", "::1")
COMMANDS = ("serve", "run-due", "publish-pending", "recompute-roadmaps", "shelf-model", "weekly-draft-offline")


class AdminLocalError(Exception):
    """A refusal; the message says why."""


def check_environment(host: str, env=os.environ) -> None:
    if (env.get("EDITION") or "free") != "free":
        raise AdminLocalError("refusing to run: admin local is the free-edition tool; EDITION must be free (or unset)")
    if host not in LOOPBACK:
        raise AdminLocalError(f"refusing to run: admin local binds to loopback only (got host {host!r})")


def make_settings(env=os.environ):
    from app.settings import Settings

    env_dev = (env.get("APP_ENV") or "").lower() == "dev"
    return Settings(edition="free", app_env="dev" if env_dev else "prod")


def build_app(settings=None, web_dir: str | pathlib.Path | None = None):
    """The FastAPI app: admin + dev routes (no student routes, no /internal), plus the exported admin web bundle at /."""
    from main import create_app

    settings = settings or make_settings()
    if settings.edition != "free":
        raise AdminLocalError("refusing to run: admin local needs EDITION=free")
    app = create_app(settings)
    if web_dir:
        d = pathlib.Path(web_dir)
        if not (d / "index.html").is_file():
            raise AdminLocalError(f"--web-dir {d} has no index.html (run: EXPO_PUBLIC_ADMIN_LOCAL=true npx expo export --platform web)")
        from fastapi.staticfiles import StaticFiles

        app.mount("/", StaticFiles(directory=str(d), html=True), name="admin-web")  # last: API routes win
    return app


def make_service(store, now: datetime):
    from app.cms.service import CmsService
    from app.packs.firestore_storage import FirestorePackStorage
    from app.packs.publisher import Publisher

    publisher = Publisher(store, FirestorePackStorage(store))
    return CmsService(store, publisher, now=lambda: now.isoformat(timespec="seconds")), publisher


def run_command(cmd: str, store, now: datetime | None = None) -> dict:
    """Runs one CLI command against a CmsStore (tests pass a MemoryStore). Idempotent: a second run writes nothing new."""
    now = now or datetime.now(timezone.utc)
    cms, publisher = make_service(store, now)
    if cmd == "run-due":
        done = cms.publish_due(actor="admin-local")
        return {"published": [o.id for o in done if o.ok], "failed": [o.id for o in done if not o.ok]}
    if cmd == "publish-pending":
        from app.packs.rebuild import build_named_pack

        from app.roadmaps.service import publish_pending_with_suggestions

        # No nightly job here: roadmap suggestions are recomputed from the packs just published (and the roadmaps pack republished).
        return publish_pending_with_suggestions(publisher, store, lambda n: build_named_pack(n, store), now.year)
    if cmd == "recompute-roadmaps":
        from app.roadmaps.service import recompute

        return recompute(store, publisher, now.year, actor="admin-local")
    if cmd == "weekly-draft-offline":
        # Offline fixtures and the mock note writer only: no network, no model (the live job is parked, see FUTURE.md).
        from app.jobs.news_sources import FixtureSource
        from app.jobs.tech_weekly import MockModel, run_draft

        return {"techWeekly": run_draft(store, [FixtureSource()], MockModel(), now)}
    raise AdminLocalError(f"unknown command {cmd!r}")


def parse_args(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("command", choices=COMMANDS)
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=8000)
    p.add_argument("--web-dir", default=None)
    p.add_argument("--target", choices=["emulator", "project"], default=None)
    p.add_argument("--project")
    p.add_argument("--confirm-project")
    return p.parse_args(argv)


def open_store(args, env=os.environ):
    import import_catalog as ic  # the importer's target guard: emulator by default, a real project only when confirmed

    ic.guard_target(args, env)
    emulator = (args.target or "emulator") == "emulator"
    project = env.get("GCLOUD_PROJECT", "demo-library") if emulator else args.project
    from app.cms.firestore_store import FirestoreStore

    return FirestoreStore(project, emulator)


def main(argv=None, env=os.environ) -> int:
    args = parse_args(argv)
    try:
        check_environment(args.host, env)
        store = open_store(args, env)
        if args.command == "serve":
            # Scheduled posts that came due while the tool was off go out now (the free edition has no scheduler).
            try:
                print(json.dumps({"runDue": run_command("run-due", store)}))
            except Exception as exc:  # noqa: BLE001 - serving must not depend on it
                print(f"run-due at start failed: {type(exc).__name__}", file=sys.stderr)
            import uvicorn

            uvicorn.run(build_app(web_dir=args.web_dir), host=args.host, port=args.port)
            return 0
        if args.command == "shelf-model":
            import run_shelf_model

            print(json.dumps(run_shelf_model.run(store.client), sort_keys=True))
            return 0
        print(json.dumps(run_command(args.command, store), sort_keys=True, default=str))
        return 0
    except AdminLocalError as exc:
        print(str(exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
