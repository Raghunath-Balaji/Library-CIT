"""Emulator-only helper routes for the dev test console.

Registered by `create_app` only when APP_ENV=dev (so they do not exist, 404, in prod). Each route additionally needs
FIRESTORE_EMULATOR_HOST (404 `not_available` otherwise) and the admin role. Nothing here is reachable outside the emulator.
"""
from __future__ import annotations

import hashlib
import os
import re
import urllib.request
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException

from app.auth import CurrentUser, require_admin
from app.cms.deps import get_optional_cms_service, get_store
from app.samples.clear import clear_samples
from app.samples.content import SeedError
from app.samples.steps import STEPS, StepContext, run_step
from app.ops.deps import get_notifier, get_now
from app.ops.service import publish_due_step, run_morning, run_nightly_stats
from app.settings import Settings, get_settings

APP_ROOT = Path(__file__).resolve().parents[3].parent  # library-app/


def require_dev_emulator(settings: Settings = Depends(get_settings)) -> None:
    if settings.app_env != "dev" or not os.environ.get("FIRESTORE_EMULATOR_HOST"):
        raise HTTPException(status_code=404, detail="not_available")


router = APIRouter(dependencies=[Depends(require_dev_emulator), Depends(require_admin)])
JOBS = ("morning", "nightly", "publish-due")


def _probe(fn) -> dict:
    try:
        return {"ok": True, "detail": fn()}
    except Exception as exc:  # noqa: BLE001 - one failed probe must not hide the others
        return {"ok": False, "detail": f"{type(exc).__name__}: {exc}"[:200]}


def rules_info(root: Path = APP_ROOT) -> dict:
    gen, tmpl = root / "firestore.rules", root / "firestore.rules.tmpl"
    path = gen if gen.exists() else tmpl
    text = path.read_text(encoding="utf-8")
    m = re.search(r"rules_version\s*=\s*'(\d+)'", text)
    return {"version": m.group(1) if m else None, "sha256": hashlib.sha256(text.encode()).hexdigest()[:12],
            "source": "generated" if path == gen else "template"}


@router.get("/health")
def health(settings: Settings = Depends(get_settings), store=Depends(get_store)):
    def fs():
        store.list_ids("meta")
        return "reachable"

    def auth():
        host = os.environ.get("FIREBASE_AUTH_EMULATOR_HOST")
        if not host:
            raise RuntimeError("FIREBASE_AUTH_EMULATOR_HOST is not set")
        # audit:allow loopback emulator reachability probe only
        with urllib.request.urlopen(f"http://{host}/", timeout=2) as r:  # noqa: S310 - local emulator
            return f"reachable (HTTP {r.status})"

    def packs():
        m = store.get("meta", "manifest")
        return {k: v.get("v") for k, v in (m or {}).get("packs", {}).items()} or None

    return {"appEnv": settings.app_env, "project": settings.gcp_project or os.environ.get("GCLOUD_PROJECT", "demo-library"),
            "firestore": _probe(fs), "auth": _probe(auth), "packs": _probe(packs), "rules": rules_info()}


@router.post("/jobs/{name}")
def run_job(name: str, store=Depends(get_store), notifier=Depends(get_notifier), now: datetime = Depends(get_now),
            cms=Depends(get_optional_cms_service), _: CurrentUser = Depends(require_admin)):
    if name == "morning":
        return {**run_morning(store, notifier, now), "publishDue": publish_due_step(cms)}
    if name == "nightly":
        return {**run_nightly_stats(store, now), "publishDue": publish_due_step(cms)}
    if name == "publish-due":
        return {"publishDue": publish_due_step(cms)}
    raise HTTPException(status_code=404, detail="unknown_job")


def get_auth_mod():
    """Seam: None means 'use the Admin SDK against the Auth emulator' (tests inject a fake)."""
    return None


@router.post("/samples/step/{name}")
def sample_step(name: str, store=Depends(get_store), cms=Depends(get_optional_cms_service), now: datetime = Depends(get_now),
                auth_mod=Depends(get_auth_mod)):
    if name not in STEPS:
        raise HTTPException(status_code=404, detail="unknown_step")
    try:
        return {"step": name, "result": run_step(name, StepContext(store, cms.publisher if cms else None, auth_mod, now))}
    except SeedError as exc:
        raise HTTPException(status_code=409, detail=str(exc))


@router.post("/samples/clear")
def sample_clear(store=Depends(get_store), cms=Depends(get_optional_cms_service)):
    return clear_samples(store, cms)
