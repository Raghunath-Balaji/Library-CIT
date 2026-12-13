import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import edition
from app.settings import Settings
from main import create_app
from tests.conftest import make_settings


def paths(app):
    return set(app.openapi()["paths"])


def test_default_edition_is_free(monkeypatch):
    monkeypatch.delenv("EDITION", raising=False)
    assert Settings().edition == "free"
    assert edition.get_edition() == "free"
    assert not edition.is_full()


def test_unknown_edition_is_a_startup_error(monkeypatch):
    with pytest.raises(ValidationError):
        Settings(edition="gold")
    monkeypatch.setenv("EDITION", "gold")
    with pytest.raises(RuntimeError):
        edition.get_edition()


def test_free_rejects_paid_config(monkeypatch):
    with pytest.raises(ValidationError, match="BREVO_API_KEY"):
        Settings(edition="free", brevo_api_key="k")
    with pytest.raises(ValidationError, match="PACKS_BUCKET"):
        Settings(edition="free", packs_bucket="b")
    monkeypatch.setenv("ASSISTANT_MODEL_DIR", "/x")
    with pytest.raises(ValidationError, match="ASSISTANT_MODEL_DIR"):
        Settings(edition="free")


def test_full_accepts_paid_config():
    s = Settings(edition="full", brevo_api_key="k", packs_bucket="b")
    assert s.edition == "full"


def test_require_full_is_404_in_free(monkeypatch):
    monkeypatch.setenv("EDITION", "free")
    with pytest.raises(Exception) as e:
        edition.require_full()
    assert getattr(e.value, "status_code", None) == 404
    monkeypatch.setenv("EDITION", "full")
    edition.require_full()


@pytest.mark.free_only
def test_free_route_table_has_admin_and_no_student_server_apis():
    p = paths(create_app(make_settings(edition="free")))
    assert "/v1/me" in p and "/health" in p
    assert "/v1/admin/packs/publish-pending" in p and "/v1/admin/roles" in p
    assert "/v1/admin/roadmaps/recompute" in p
    for gone in ("/v1/loans/{loan_id}/renew", "/v1/assistant/ask", "/v1/requests", "/v1/roadmaps/custom-stage",
                 "/v1/insights/misses", "/v1/admin/insights", "/v1/admin/assistant/stats", "/v1/admin/tech-weekly/draft"):
        assert gone not in p
    assert not any(x.startswith("/internal") for x in p)


@pytest.mark.full_only
def test_full_route_table_keeps_everything():
    p = paths(create_app(make_settings(edition="full")))
    for there in ("/v1/loans/{loan_id}/renew", "/v1/assistant/ask", "/v1/requests", "/v1/roadmaps/custom-stage",
                  "/v1/insights/misses", "/v1/admin/insights", "/v1/admin/assistant/stats", "/internal/jobs/morning"):
        assert there in p


def test_free_app_answers_404_for_parked_routes_and_health_ok():
    c = TestClient(create_app(make_settings(edition="free")))
    assert c.get("/health").status_code == 200
    assert c.post("/internal/jobs/morning").status_code == 404
    assert c.post("/v1/assistant/ask", json={"q": "x"}).status_code == 404


def test_free_notifier_never_builds_http_client():
    from datetime import datetime, timezone

    from app.ops import deps
    from app.ops.notify import InAppNotifier

    class Store:
        def __init__(self):
            self.docs = []

        def set(self, c, i, d, merge=False):
            self.docs.append((c, i, d))

    n = deps.get_notifier(store=Store(), settings=make_settings(edition="free"), now=datetime.now(timezone.utc))
    assert isinstance(n, InAppNotifier) and not hasattr(n, "http")
    n.send("u1", "due_soon", "t", "b", "l1", True)
    assert n.store.docs[0][0] == "notifications"
