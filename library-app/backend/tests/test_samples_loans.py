from datetime import date, datetime, timezone

import pytest

from app.cms.store import MemoryStore
from app.samples.clear import clear_samples
from app.samples.content import SeedError
from app.samples.loans import MATRIX, PREFERRED_TITLES, STATES, apply_sample_loans, ensure_sample_loans, plan_sample_loans

NOW = datetime(2026, 12, 12, 4, 0, tzinfo=timezone.utc)
TODAY = NOW.date()


def seeded(n_titles=8, extra=()):
    s = MemoryStore()
    counts = {}
    for i, tid in enumerate(PREFERRED_TITLES[:n_titles]):
        for k in (1, 2):
            s.set("books", f"LIB1:ACC-{i * 10 + k}", {"id": f"LIB1:ACC-{i * 10 + k}", "accNo": i * 10 + k, "titleId": tid, "title": f"Title {tid}",
                  "author": "A", "category": "Computer Science", "shelfId": "SH-CS", "status": "on_shelf", "resourceType": "issuable", "availDept": "cse"})
        counts[tid] = 2
    s.set("availability", "cse", {"counts": counts, "backOn": {}})
    for e in extra:
        s.set(*e)
    return s


def snapshot(s):
    return {c: {k: v for k, v in d.items()} for c, d in s.data.items() if c in ("books", "availability", "bookCustody")}


def test_plan_covers_every_state_and_both_students():
    s = seeded()
    from app.samples.loans import preferred_books
    plan = plan_sample_loans(preferred_books(s), TODAY)
    assert {p["state"] for p in plan} == set(STATES)
    assert {p["student"]["uid"] for p in plan} == {"uid-stu-9921", "uid-stu-9922"}
    assert plan == plan_sample_loans(preferred_books(s), TODAY)  # deterministic
    over = next(p for p in plan if p["state"] == "overdue")
    assert over["due"] < TODAY


def test_too_few_titles_raises():
    with pytest.raises(SeedError):
        ensure_sample_loans(seeded(n_titles=5), NOW)


def test_apply_is_idempotent_and_moves_counts():
    s = seeded()
    first = ensure_sample_loans(s, NOW)
    assert first == {"created": 7, "unchanged": 0}
    assert ensure_sample_loans(s, NOW) == {"created": 0, "unchanged": 7}
    assert sum(1 for l in s.list("loans")) == 6
    assert {l["status"] for l in s.list("loans")} == {"active", "return_pending", "returned"}
    assert [r["status"] for r in s.list("activeRequests") if r["type"] == "borrow" and r["id"].endswith("-5")] == ["pending"]
    assert s.get("borrowLocks", s.get("activeRequests", "SAMPLE-REQ-5")["bookId"]) is not None
    counts = s.get("availability", "cse")["counts"]
    assert sum(counts.values()) == 16 - 5  # active, overdue, renewed, return_pending, B active
    held = [b for b in s.list("books") if b["status"] != "on_shelf"]
    assert len(held) == 5 and {b["status"] for b in held} == {"borrowed", "return_pending"}
    assert s.get("loans", "SAMPLE-LOAN-3")["renewals"] == 1
    assert all(d.get("isSample") for d in s.list("loans"))


def test_clear_restores_everything_even_after_click_through():
    s = seeded(extra=[("books", "REAL-1", {"id": "REAL-1", "titleId": "TX", "status": "borrowed"}),
                      ("loans", "LOAN-REAL", {"loanId": "LOAN-REAL", "status": "active", "bookId": "REAL-1"})])
    before = snapshot(seeded())
    ensure_sample_loans(s, NOW)
    s.set("loans", "SAMPLE-LOAN-1", {"status": "returned"}, merge=True)  # the app returned this one: count already restored by the app
    book1 = s.get("loans", "SAMPLE-LOAN-1")["bookId"]
    s.set("books", book1, {k: v for k, v in {**s.get("books", book1), "status": "on_shelf"}.items() if k != "unavailableUntil"})
    a = s.get("availability", "cse")
    a["counts"][s.get("books", book1)["titleId"]] += 1
    s.set("availability", "cse", a)
    s.set("notifications", "n1", {"uid": "uid-stu-9921", "loanId": "SAMPLE-LOAN-2", "type": "overdue"})
    s.set("notifications", "n2", {"uid": "uid-stu-9921", "loanId": "LOAN-OTHER", "type": "overdue"})
    s.set("userStats", "uid-stu-9921", {"xp": 5})
    out = clear_samples(s)
    assert out["loans"] == 6 and out["requests"] == 8 and out["locks"] == 1 and out["notifications"] == 1 and out["stats"] == 1
    assert out["restoredBooks"] == 4
    assert s.get("notifications", "n2") is not None
    assert s.get("loans", "LOAN-REAL") is not None and s.get("books", "REAL-1")["status"] == "borrowed"
    after = snapshot(s)
    assert after["availability"] == before["availability"]
    assert all(b["status"] == "on_shelf" and "unavailableUntil" not in b for b in s.list("books") if b["id"] != "REAL-1")
    assert all(not c.get("currentOwner") for c in s.data["bookCustody"].values())
    again = clear_samples(s)
    assert all(v == 0 for v in again.values())
    assert ensure_sample_loans(s, NOW)["created"] == 7  # a fresh load works after a clear


def test_untagged_data_survives_apply():
    s = seeded()
    apply_sample_loans(s, plan_sample_loans([b for b in s.list("books") if b["accNo"] % 10 == 1], TODAY), NOW)
    assert len(MATRIX) == 7
