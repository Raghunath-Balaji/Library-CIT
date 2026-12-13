import importlib.util
import json
from datetime import datetime, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.cms.store import MemoryStore

PATH = Path(__file__).resolve().parents[1] / "admin_local.py"
spec = importlib.util.spec_from_file_location("admin_local", PATH)
AL = importlib.util.module_from_spec(spec)
spec.loader.exec_module(AL)

NOW = datetime(2026, 12, 12, 4, 0, tzinfo=timezone.utc)


def test_refuses_non_loopback_host_and_full_edition():
    with pytest.raises(AL.AdminLocalError, match="loopback"):
        AL.check_environment("0.0.0.0", {})
    with pytest.raises(AL.AdminLocalError, match="loopback"):
        AL.check_environment("192.168.1.5", {"EDITION": "free"})
    with pytest.raises(AL.AdminLocalError, match="EDITION"):
        AL.check_environment("127.0.0.1", {"EDITION": "full"})
    for h in ("127.0.0.1", "localhost", "::1"):
        AL.check_environment(h, {})  # default edition is free


def test_main_returns_1_with_a_message_for_refusals(capsys):
    assert AL.main(["run-due", "--host", "0.0.0.0"], env={"FIRESTORE_EMULATOR_HOST": "127.0.0.1:8080"}) == 1
    assert "loopback" in capsys.readouterr().err
    assert AL.main(["run-due"], env={"EDITION": "full", "FIRESTORE_EMULATOR_HOST": "x"}) == 1


def test_main_refuses_a_real_project_without_the_confirm_flags():
    # the importer's guard: no emulator host and no confirmed project means exit, before any client is built
    with pytest.raises(SystemExit):
        AL.main(["run-due"], env={})
    with pytest.raises(SystemExit):
        AL.main(["run-due", "--target", "project", "--project", "p1"], env={})
    with pytest.raises(SystemExit):
        AL.main(["run-due", "--target", "project", "--project", "demo-x", "--confirm-project", "demo-x"], env={})


def test_route_table_is_admin_and_dev_only():
    app = AL.build_app()
    paths = set(app.openapi()["paths"])
    assert "/v1/admin/packs/publish-pending" in paths and "/v1/admin/content/run-due" in paths and "/health" in paths
    assert not any(p.startswith("/internal") for p in paths)
    for gone in ("/v1/loans/{loan_id}/renew", "/v1/assistant/ask", "/v1/requests", "/v1/admin/assistant/stats"):
        assert gone not in paths


def test_serves_the_exported_web_bundle_same_origin(tmp_path):
    (tmp_path / "index.html").write_text("<html>admin</html>")
    c = TestClient(AL.build_app(web_dir=tmp_path))
    assert "admin" in c.get("/").text
    assert c.get("/health").json()["status"] == "ok"
    assert c.get("/v1/me").status_code == 401  # API routes still win over the static mount
    with pytest.raises(AL.AdminLocalError, match="index.html"):
        AL.build_app(web_dir=tmp_path / "missing")


def post(**kw):
    return {"clubId": "club-a", "title": "A", "excerpt": "e", "body": "b", "topics": ["linux"], "kind": "article",
            "status": "draft", "version": 0, **kw}


def seeded():
    store = MemoryStore()
    store.set("topics", "linux", {"slug": "linux", "name": "Linux", "status": "published", "version": 1})
    store.set("clubs", "club-a", {"slug": "club-a", "name": "A", "description": "d", "status": "published", "version": 1})
    store.set("posts", "p1", post(publishAt="2026-12-11T00:00:00Z"))
    store.set("posts", "p2", post(publishAt="2026-12-13T00:00:00Z"))
    return store


def test_run_due_publishes_only_what_is_due_and_is_idempotent():
    store = seeded()
    first = AL.run_command("run-due", store, NOW)
    assert first == {"published": ["p1"], "failed": []}
    assert store.get("posts", "p1")["status"] == "published" and store.get("posts", "p2")["status"] == "draft"
    assert AL.run_command("run-due", store, NOW) == {"published": [], "failed": []}


def test_publish_pending_puts_packs_in_firestore_and_a_second_run_is_a_no_op():
    store = seeded()
    AL.run_command("run-due", store, NOW)
    first = AL.run_command("publish-pending", store, NOW)
    assert first["published"] == [] or all(r["changed"] for r in first["published"])
    assert first["roadmaps"] == {"skipped": "catalog_pack_missing"} and first["assistant"] == {"changed": True}  # no catalog pack in this store: nothing to suggest from
    hub = store.get("meta", "manifest")["packs"]["hub"]
    assert hub["url"] == f"fs://packs/hub@v{hub['v']}" and store.get("packs", f"hub@v{hub['v']}")["nChunks"] == 0
    second = AL.run_command("publish-pending", store, NOW)
    assert second == {"published": [], "roadmaps": {"skipped": "catalog_pack_missing"}, "assistant": {"changed": False}}
    assert store.get("meta", "manifest")["packs"]["hub"]["v"] == hub["v"]


def test_weekly_draft_offline_uses_fixtures_only(monkeypatch):
    import urllib.request

    def boom(*a, **k):
        raise AssertionError("network used")

    monkeypatch.setattr(urllib.request, "urlopen", boom)
    store = seeded()
    out = AL.run_command("weekly-draft-offline", store, NOW)
    assert out["techWeekly"]["candidates"] > 0


def test_recompute_roadmaps_skips_without_a_catalog_pack():
    out = AL.run_command("recompute-roadmaps", MemoryStore(), NOW)
    assert out.get("skipped") == "catalog_pack_missing"


def test_unknown_command_is_refused():
    with pytest.raises(AL.AdminLocalError):
        AL.run_command("nope", MemoryStore())
