"""Console dev routes: absent in prod, emulator-only, admin-only."""
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

import app.auth as auth_mod
from app.cms.deps import get_optional_cms_service, get_store
from app.cms.store import MemoryStore
from app.ops.deps import get_notifier, get_now
from main import create_app
from tests.conftest import make_settings

H = {"Authorization": "Bearer t"}
NOW = datetime(2026, 12, 12, 4, 0, tzinfo=timezone.utc)
ROUTES = [("get", "/v1/dev/health"), ("post", "/v1/dev/jobs/morning"), ("post", "/v1/dev/jobs/nightly"),
          ("post", "/v1/dev/jobs/publish-due"), ("post", "/v1/dev/samples/load")]


class Rec:
    def send(self, *a, **k):
        pass


def build(app_env, monkeypatch, emulator=True, role="admin"):
    if emulator:
        monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:1")
    else:
        monkeypatch.delenv("FIRESTORE_EMULATOR_HOST", raising=False)
    app = create_app(make_settings(app_env=app_env))
    store = MemoryStore()
    app.dependency_overrides[get_store] = lambda: store
    app.dependency_overrides[get_optional_cms_service] = lambda: None
    app.dependency_overrides[get_notifier] = lambda: Rec()
    app.dependency_overrides[get_now] = lambda: NOW
    monkeypatch.setattr(auth_mod, "verify_firebase_token",
                        lambda t: {"uid": "u1", "email": "a@college.edu", "email_verified": True, "role": role})
    return TestClient(app), store


@pytest.mark.parametrize("method,path", ROUTES)
def test_prod_has_no_dev_routes(monkeypatch, method, path):
    c, _ = build("prod", monkeypatch)
    assert getattr(c, method)(path, headers=H).status_code == 404
    assert getattr(c, method)(path).status_code == 404


@pytest.mark.parametrize("method,path", ROUTES[:4])
def test_dev_without_emulator_is_404(monkeypatch, method, path):
    c, _ = build("dev", monkeypatch, emulator=False)
    r = getattr(c, method)(path, headers=H)
    assert r.status_code == 404 and r.json()["detail"] == "not_available"


def test_auth_matrix(monkeypatch):
    c, _ = build("dev", monkeypatch)
    assert c.post("/v1/dev/jobs/morning").status_code == 401
    c, _ = build("dev", monkeypatch, role="student")
    assert c.post("/v1/dev/jobs/morning", headers=H).status_code == 403


def test_jobs_run_for_admin(monkeypatch):
    c, _ = build("dev", monkeypatch)
    m = c.post("/v1/dev/jobs/morning", headers=H).json()
    assert {"dueSoon", "overdue", "publishDue"} <= set(m)
    n = c.post("/v1/dev/jobs/nightly", headers=H).json()
    assert "students" in n and "publishDue" in n
    assert c.post("/v1/dev/jobs/publish-due", headers=H).json() == {"publishDue": {"skipped": "storage_not_configured"}}
    assert c.post("/v1/dev/jobs/weekly", headers=H).status_code == 404


def test_health_reports_each_probe_and_rules(monkeypatch):
    monkeypatch.delenv("FIREBASE_AUTH_EMULATOR_HOST", raising=False)
    c, _ = build("dev", monkeypatch)
    h = c.get("/v1/dev/health", headers=H).json()
    assert h["firestore"] == {"ok": True, "detail": "reachable"}
    assert h["auth"]["ok"] is False  # env var missing, reported, did not break the rest
    assert h["rules"]["version"] == "2" and len(h["rules"]["sha256"]) == 12
