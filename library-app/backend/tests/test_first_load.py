"""The throttled, resumable first load (free edition): write counts, zero existence reads, cap, resume, idempotence, guards."""
import importlib.util
import json
import pathlib
import sys
from datetime import datetime, timedelta, timezone

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from test_catalog_model import REAL, make_workbook  # noqa: E402

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "first_load.py"
spec = importlib.util.spec_from_file_location("first_load", SCRIPT)
fl = importlib.util.module_from_spec(spec)
sys.modules["first_load"] = fl
spec.loader.exec_module(fl)

NOW = datetime(2026, 12, 13, 18, 0, tzinfo=timezone.utc)
NOW_ISO = "2026-12-13T18:00:00+00:00"


class CountingPort:
    """The fake Firestore port: counts reads and writes and keeps the documents."""

    def __init__(self):
        self.docs: dict = {}
        self.reads = 0
        self.writes = 0
        self.history: list = []

    def get_many(self, col, ids):
        self.reads += len(ids)
        return {i: self.docs[(col, i)] for i in ids if (col, i) in self.docs}

    def commit(self, ops):
        assert len(ops) <= 400
        for col, i, data, merge in ops:
            self.writes += 1
            self.history.append((col, i))
            self.docs[(col, i)] = {**self.docs.get((col, i), {}), **data} if merge else dict(data)


def args_for(xlsx, **kw):
    ns = fl.parse_args(["--xlsx", str(xlsx), "--books-json", ""])
    for k, v in kw.items():
        setattr(ns, k, v)
    return ns


@pytest.fixture(scope="module")
def small(tmp_path_factory):
    p = tmp_path_factory.mktemp("fl") / "c.xlsx"
    make_workbook(p)
    return fl.build_ops(args_for(p), NOW_ISO)


def run(ops, port, tmp_path, *, cap=18000, fresh=True, now=NOW, batch=400):
    return fl.run(ops, port, cap=cap, fresh=fresh, checkpoint=tmp_path / "cp.json", now=now, now_iso=NOW_ISO, batch_size=batch)


def test_plan_merges_each_document_once_in_the_designed_order(small):
    keys = [(c, i) for c, i, _d, _m in small]
    assert len(keys) == len(set(keys))
    cols = [c for c, *_ in small]
    assert cols.index("titles") < cols.index("books") < cols.index("availability") < cols.index("topics")
    title = next(d for c, i, d, _ in small if (c, i) == ("titles", "T1"))
    assert title["locMemory"]["home"]["shelfId"] and "id" in title
    copy = next(d for c, i, d, _ in small if (c, i) == ("books", "LIB1:ACC-1"))
    assert copy["loc"]["source"] == "seed" and copy["shelfId"] == copy["loc"]["shelfId"]
    assert fl.plan_sha(small) == fl.plan_sha(list(small))


def test_fresh_load_has_one_read_and_writes_every_document_once(small, tmp_path):
    port = CountingPort()
    out = run(small, port, tmp_path)
    assert out["done"] and port.reads == 1  # only meta/firstLoad
    assert port.writes == len(small) + 1  # one batch, one mirror write
    docs = [h for h in port.history if h != ("meta", "firstLoad")]
    assert len(docs) == len(set(docs)) == len(small)
    assert port.docs[("meta", "firstLoad")]["done"] is True


def test_rerun_after_done_writes_nothing(small, tmp_path):
    port = CountingPort()
    run(small, port, tmp_path)
    before = port.writes
    again = run(small, port, tmp_path)
    assert port.writes == before and again["writesThisRun"] == 0 and again["done"]


def test_stops_at_the_cap_and_resumes_the_next_quota_day(small, tmp_path, capsys):
    port = CountingPort()
    first = run(small, port, tmp_path, cap=120, batch=50)
    assert not first["done"] and first["writesToday"] <= 120 and first["next"] < len(small)
    assert "resumeAfter" in first and first["resumeAfter"].endswith("IST")
    assert "resume after" in capsys.readouterr().err
    same_day = run(small, port, tmp_path, cap=120, batch=50, now=NOW + timedelta(hours=1))
    assert same_day["writesThisRun"] == 0 and not same_day["done"]  # the cap is per quota day
    cap_total = first["writesThisRun"]
    days = 1
    while True:
        days += 1
        out = run(small, port, tmp_path, cap=120, batch=50, now=NOW + timedelta(days=days - 1))
        assert out["writesToday"] <= 120
        if out["done"]:
            break
        assert days < 10
    docs = [h for h in port.history if h != ("meta", "firstLoad")]
    assert len(docs) == len(set(docs)) == len(small)  # every document exactly once across the days
    assert days >= 3 and cap_total <= 120


def test_resume_without_a_checkpoint_uses_meta_first_load(small, tmp_path):
    port = CountingPort()
    run(small, port, tmp_path, cap=120, batch=50)
    (tmp_path / "cp.json").unlink()
    out = run(small, port, tmp_path, cap=500, batch=50, now=NOW + timedelta(days=1))
    assert out["done"]
    docs = [h for h in port.history if h != ("meta", "firstLoad")]
    assert len(docs) == len(set(docs)) == len(small)


def test_a_different_plan_is_refused(small, tmp_path):
    port = CountingPort()
    run(small, port, tmp_path, cap=120, batch=50)
    other = [*small[:-1], ("topics", "zzz", {"slug": "zzz"}, False)]
    with pytest.raises(SystemExit, match="plan changed"):
        run(other, port, tmp_path, cap=120, batch=50, now=NOW + timedelta(days=1))
    (tmp_path / "cp.json").unlink()
    with pytest.raises(SystemExit, match="another plan"):
        run(other, port, tmp_path, cap=120, batch=50, now=NOW + timedelta(days=1))


def test_not_fresh_skips_documents_that_already_match(small, tmp_path):
    port = CountingPort()
    run(small, port, tmp_path)
    (tmp_path / "cp.json").unlink()
    del port.docs[("meta", "firstLoad")]
    port.history.clear()
    out = run(small, port, tmp_path, fresh=False)
    assert port.history == [("meta", "firstLoad")] and out["reads"] > 1


def test_guard_flags(monkeypatch, tmp_path):
    monkeypatch.delenv("FIRESTORE_EMULATOR_HOST", raising=False)
    base = ["--xlsx", str(tmp_path / "none.xlsx")]
    with pytest.raises(SystemExit):
        fl.ic.guard_target(fl.parse_args([*base, "--target", "project", "--project", "p"]), {})
    with pytest.raises(SystemExit):
        fl.ic.guard_target(fl.parse_args([*base, "--target", "project", "--project", "demo-x", "--confirm-project", "demo-x"]), {})
    with pytest.raises(SystemExit):
        fl.ic.guard_target(fl.parse_args(base), {})  # emulator without FIRESTORE_EMULATOR_HOST
    assert fl.parse_args(base).max_writes_per_day == 18000


def test_quota_day_is_pacific_and_the_reset_is_shown_in_ist():
    assert fl.quota_day(datetime(2026, 12, 13, 7, 59, tzinfo=timezone.utc)) == "2026-12-12"
    assert fl.quota_day(datetime(2026, 12, 13, 8, 0, tzinfo=timezone.utc)) == "2026-12-13"
    assert fl.next_reset_ist(datetime(2026, 12, 13, 18, 0, tzinfo=timezone.utc)) == "2026-12-14 13:30 IST"


@pytest.mark.skipif(not REAL.exists(), reason="real workbook not present")
def test_real_register_counts_and_two_day_load(tmp_path):
    ops = fl.build_ops(args_for(REAL), NOW_ISO)
    by = {c: sum(1 for o in ops if o[0] == c) for c in {o[0] for o in ops}}
    assert by["titles"] == 4223 and by["books"] == 22840 and by["availability"] == 18 and by["shelves"] == 7
    port = CountingPort()
    d1 = run(ops, port, tmp_path, cap=18000)
    assert not d1["done"] and d1["writesToday"] <= 18000 and port.reads == 1
    d2 = run(ops, port, tmp_path, cap=18000, now=NOW + timedelta(days=1))
    assert d2["done"] and port.reads == 2
    assert abs(port.writes - 27600) <= 0.02 * 27600, port.writes  # design: about 27.6k writes, 2 days
    docs = [h for h in port.history if h != ("meta", "firstLoad")]
    assert len(docs) == len(set(docs)) == len(ops)
    assert run(ops, port, tmp_path, cap=18000, now=NOW + timedelta(days=2))["writesThisRun"] == 0
    cp = json.loads((tmp_path / "cp.json").read_text())
    assert cp["next"] == len(ops)


def test_incremental_tools_share_the_daily_write_cap():
    plan = fl.ic
    assert plan.write_cap(None, "emulator") is None and plan.write_cap(None, None) is None
    assert plan.write_cap(None, "project") == 8000 and plan.write_cap(500, "project") == 500
    plan.enforce_write_cap(8000, 8000)
    plan.enforce_write_cap(10**6, None)
    with pytest.raises(SystemExit, match="first_load.py"):
        plan.enforce_write_cap(8001, 8000)


def test_tag_titles_apply_refuses_over_the_cap():
    spec_t = importlib.util.spec_from_file_location("tag_titles_cap", SCRIPT.with_name("tag_titles.py"))
    tt = importlib.util.module_from_spec(spec_t)
    spec_t.loader.exec_module(tt)
    args = tt.parse_args(["--apply", "--max-writes-per-day", "1"])
    store = tt.open_store(args)
    with pytest.raises(SystemExit, match="over the cap of 1"):
        tt.run(args, store)
    assert tt.parse_args([]).max_writes_per_day is None
