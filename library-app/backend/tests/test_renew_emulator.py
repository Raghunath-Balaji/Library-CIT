"""Two simultaneous renewals of one loan on the Firestore emulator: exactly one wins (mock data only)."""
import os
import threading
from datetime import datetime, timezone

import pytest

from app.ops.core import RenewError
from app.ops.service import renew_loan

pytestmark = [pytest.mark.emulator,
              pytest.mark.skipif(not os.environ.get("FIRESTORE_EMULATOR_HOST"), reason="needs Firestore emulator")]

NOW = datetime(2026, 12, 12, 4, 0, tzinfo=timezone.utc)


class Rec:
    def __init__(self):
        self.sent = []

    def send(self, *a):
        self.sent.append(a)


def test_concurrent_renew_one_wins():
    from app.cms.firestore_store import FirestoreStore

    store = FirestoreStore("demo-library", emulator=True)
    for col in ("loans", "books", "activeRequests", "availability", "auditLog", "config"):
        for d in store.client.collection(col).stream():
            d.reference.delete()
    store.set("loans", "LR1", {"loanId": "LR1", "studentUid": "u1", "status": "active", "bookId": "LIB1:R-1",
                               "bookTitle": "C Book", "dueAt": "2026-12-20", "renewals": 0})
    store.set("books", "LIB1:R-1", {"titleId": "T1", "availDept": "cse"})
    rec, results = Rec(), []
    start = threading.Barrier(2)

    def go():
        start.wait()
        try:
            results.append(("ok", renew_loan(store, rec, "u1", "LR1", NOW)["renewals"]))
        except RenewError as e:
            results.append(("err", e.code))
        except Exception as e:  # surfaced by the assertion below instead of dying silently in the thread
            results.append(("crash", repr(e)))

    threads = [threading.Thread(target=go) for _ in range(2)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    assert sorted(results) == [("err", "already_renewed"), ("ok", 1)]
    assert store.get("loans", "LR1")["renewals"] == 1
    assert store.get("loans", "LR1")["dueAt"] == "2027-01-03"
    assert len(rec.sent) == 1
