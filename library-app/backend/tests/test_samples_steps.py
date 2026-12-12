import importlib.util
import sys
from pathlib import Path

import pytest

from app.samples.steps import STEPS, StepContext, require_emulator, run_step
from app.samples.content import SeedError
from tests.test_dev_routes import H, build
from tests.test_samples_loans import seeded

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "load_samples.py"


def load_script():
    spec = importlib.util.spec_from_file_location("load_samples", SCRIPT)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def test_step_order():
    assert STEPS == ("accounts", "catalog", "placement", "summaries", "content", "packs", "loans")


def test_refuses_without_emulator(monkeypatch, capsys):
    monkeypatch.delenv("FIRESTORE_EMULATOR_HOST", raising=False)
    with pytest.raises(SeedError, match="FIRESTORE_EMULATOR_HOST"):
        require_emulator()
    with pytest.raises(SeedError):
        run_step("loans", StepContext(seeded()))
    assert load_script().main(["--steps", "loans"]) == 1
    assert "FIRESTORE_EMULATOR_HOST" in capsys.readouterr().err


def test_dry_run_and_unknown_step(monkeypatch, capsys):
    monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:1")
    m = load_script()
    assert m.main(["--dry-run", "--steps", "loans,packs"]) == 0
    assert '"steps": [\n    "loans",\n    "packs"' in capsys.readouterr().out
    assert m.main(["--steps", "bogus"]) == 2


def test_script_has_no_project_target():
    assert "--target" not in SCRIPT.read_text().split("def parse_args")[1].split("def build_context")[0]


def test_accounts_step_uses_injected_auth(monkeypatch):
    monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:1")
    from tests.test_seed_emulator import FakeAuth
    a, store = FakeAuth(), seeded()
    out = run_step("accounts", StepContext(store, auth_mod=a))
    assert len(out["accounts"]) == 5 and "editor@college.edu" in a.users
    assert store.get("users", "uid-clb-0001")["role"] == "student"


def test_routes_run_steps_and_clear(monkeypatch):
    c, store = build("dev", monkeypatch)
    for k, v in seeded().data.items():
        store.data[k] = v
    r = c.post("/v1/dev/samples/step/loans", headers=H)
    assert r.status_code == 200 and r.json()["result"]["created"] == 7
    assert c.post("/v1/dev/samples/step/loans", headers=H).json()["result"]["created"] == 0
    assert c.post("/v1/dev/samples/step/bogus", headers=H).status_code == 404
    assert c.post("/v1/dev/samples/step/content", headers=H).json()["detail"] == "storage_not_configured"
    cleared = c.post("/v1/dev/samples/clear", headers=H).json()
    assert cleared["loans"] == 6
    assert all(v == 0 for v in c.post("/v1/dev/samples/clear", headers=H).json().values())


def test_prod_has_no_sample_routes(monkeypatch):
    c, _ = build("prod", monkeypatch)
    assert c.post("/v1/dev/samples/step/loans", headers=H).status_code == 404
    assert c.post("/v1/dev/samples/clear", headers=H).status_code == 404
