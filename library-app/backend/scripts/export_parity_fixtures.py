#!/usr/bin/env python3
"""Export shared parity fixtures (Python is the reference; the TS ports are tested against these files).

    python backend/scripts/export_parity_fixtures.py [--only pack] [--out seed/fixtures/parity]

Each section writes one deterministic JSON file. Pure computation, no network, no Firebase.
"""
from __future__ import annotations

import argparse
import base64
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1]))

from app.packs.builder import encode_pack  # noqa: E402

OUT = HERE.parents[2] / "seed" / "fixtures" / "parity"


def b64(b: bytes) -> str:
    return base64.b64encode(b).decode("ascii")


def export_pack(out: pathlib.Path) -> None:
    """A pack encoded exactly as the publisher does, split like FirestorePackStorage chunks it."""
    pack = {"name": "hub", "rows": [{"id": f"r{i}", "title": f"Zażółć gęślą jaźń {i} ☃ \U0001F4DA தமிழ்"} for i in range(40)]}
    blob = encode_pack(pack)
    chunk = max(1, len(blob.gz) // 3 + 1)
    parts = [blob.gz[i:i + chunk] for i in range(0, len(blob.gz), chunk)]
    data = {"raw": blob.raw.decode("utf-8"), "sha256": blob.sha256, "gz": b64(blob.gz), "parts": [b64(p) for p in parts]}
    (out / "pack.json").write_text(json.dumps(data, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")


def export_renewal(out: pathlib.Path) -> None:
    """plan_renewal over a grid of loans, dates and rules (error code or the three fields the free client writes)."""
    from datetime import date

    from app.ops.core import OpsRules, RenewError, plan_renewal

    today = date(2026, 12, 12)
    rules_docs = [None, {"renewalDays": 7}, {"maxRenewals": 2, "renewalDays": 30}, {"renewalDays": 999}, {"maxRenewals": 0}]
    loans = [
        {"id": "ok", "studentUid": "u1", "status": "active", "dueAt": "2026-12-15", "renewals": 0},
        {"id": "due-today", "studentUid": "u1", "status": "active", "dueAt": "2026-12-12", "renewals": 0},
        {"id": "overdue", "studentUid": "u1", "status": "active", "dueAt": "2026-12-11", "renewals": 0},
        {"id": "renewed", "studentUid": "u1", "status": "active", "dueAt": "2026-12-20", "renewals": 1},
        {"id": "twice-ok", "studentUid": "u1", "status": "active", "dueAt": "2026-12-20", "renewals": 2},
        {"id": "other", "studentUid": "u2", "status": "active", "dueAt": "2026-12-15", "renewals": 0},
        {"id": "returned", "studentUid": "u1", "status": "returned", "dueAt": "2026-12-15", "renewals": 0},
        {"id": "pending-return", "studentUid": "u1", "status": "return_pending", "dueAt": "2026-12-15", "renewals": 0},
        {"id": "old-display", "studentUid": "u1", "status": "active", "dueDate": "Dec 14, 2026", "renewals": 0},
        {"id": "no-date", "studentUid": "u1", "status": "active", "renewals": 0},
        {"id": "year-end", "studentUid": "u1", "status": "active", "dueAt": "2026-12-31", "renewals": 0},
        {"id": "leap", "studentUid": "u1", "status": "active", "dueAt": "2028-02-20", "renewals": 0},
    ]
    cases = []
    for ri, rd in enumerate(rules_docs):
        rules = OpsRules.from_doc(rd)
        for loan in loans:
            for pending in (False, True):
                row = {"rules": rd, "loan": {k: v for k, v in loan.items() if k != "id"}, "uid": "u1", "today": today.isoformat(), "pending": pending,
                       "name": f"{loan['id']}/rules{ri}/pending={pending}"}
                try:
                    p = plan_renewal({k: v for k, v in loan.items() if k != "id"}, "u1", today, rules, pending)
                    row["expect"] = {"dueAt": p["dueAt"], "dueDate": p["dueDate"], "renewals": p["renewals"]}
                except RenewError as e:
                    row["expect"] = {"error": e.code}
                cases.append(row)
    (out / "renewal.json").write_text(json.dumps({"cases": cases}, indent=1, sort_keys=True) + "\n", encoding="utf-8")


def export_notices(out: pathlib.Path) -> None:
    """due_reminders / overdue_alerts plus the notice texts run_morning sends, over loans x days x rules."""
    import random
    from datetime import date, timedelta

    from app.ops.core import OpsRules, due_reminders, format_due, loan_due, overdue_alerts

    rng = random.Random(11)
    rules_docs = [None, {"reminderLeadDays": 3}, {"reminderLeadDays": 0, "overdueRepeatDays": 1}, {"overdueMaxNotices": 2, "overdueRepeatDays": 5}]
    base = date(2026, 12, 12)
    loans = []
    for i in range(48):
        due = base + timedelta(days=rng.randint(-12, 8))
        loan = {"loanId": f"L{i}", "status": rng.choice(["active"] * 4 + ["returned", "return_pending"]), "bookTitle": f"Book {i}"}
        kind = rng.choice(["dueAt", "dueAt", "dueDate", "none"])
        if kind == "dueAt":
            loan["dueAt"] = due.isoformat()
        elif kind == "dueDate":
            loan["dueDate"] = format_due(due)
        if rng.random() < 0.2:
            loan["reminderSentAt"] = "2026-12-10T05:00:00+00:00"
        if rng.random() < 0.4:
            loan["overdueNotifyCount"] = rng.randint(0, 3)
            loan["overdueNotifiedAt"] = (base - timedelta(days=rng.randint(0, 6))).isoformat() + "T05:00:00+00:00"
        loans.append(loan)
    cases = []
    for rd in rules_docs:
        rules = OpsRules.from_doc(rd) if hasattr(OpsRules, "from_doc") else OpsRules(**(rd or {}))
        for off in range(-1, 4):
            today = base + timedelta(days=off)
            due = [{"loanId": l["loanId"], "title": "Book due soon",
                    "body": f'"{l.get("bookTitle", "Your book")}" is due {format_due(loan_due(l))}.'} for l in due_reminders(loans, today, rules)]
            over = [{"loanId": l["loanId"], "email": email, "title": "Book overdue",
                     "body": f'"{l.get("bookTitle", "Your book")}" is {(today - loan_due(l)).days} day(s) overdue. Please return it.'}
                    for l, email in overdue_alerts(loans, today, rules)]
            cases.append({"rules": rd, "today": today.isoformat(), "due": due, "overdue": over})
    (out / "notices.json").write_text(json.dumps({"loans": loans, "cases": cases}, indent=1, sort_keys=True) + "\n", encoding="utf-8")


def export_stats(out: pathlib.Path) -> None:
    """compute_stats over seeded random loan histories plus ISO-week edge cases (year end, XP cap, ties)."""
    import random
    from datetime import date, timedelta

    from app.ops.stats import compute_stats

    rng = random.Random(23)
    cats = ["Computer Science", "Physics", "History", "Poetry", "Law", "Maths", "Art"]
    sets = []

    def loan(i, out_d, back_d, cat=None, status="returned"):
        l = {"loanId": f"L{i}", "status": status, "issueDate": out_d.isoformat()}
        if back_d:
            l["returnedDate"] = back_d.isoformat()
        if cat:
            l["category"] = cat
        return l

    for n in range(60):
        start = date(2026, 1, 1) + timedelta(days=rng.randint(0, 300))
        ls = []
        for i in range(rng.randint(0, 25)):
            o = start + timedelta(days=rng.randint(0, 60))
            if rng.random() < 0.25:
                ls.append(loan(i, o, None, rng.choice(cats), "active"))
            else:
                ls.append(loan(i, o, o + timedelta(days=rng.randint(0, 20)), rng.choice(cats + [None])))
        sets.append(ls)
    # 20 returns in one ISO week hits the weekly XP cap; year-end weeks 2026-W53 / 2027-W01
    sets.append([loan(i, date(2026, 12, 20), date(2026, 12, 29), cats[i % 7]) for i in range(20)])
    sets.append([loan(i, date(2026, 12, 20) + timedelta(days=i), date(2026, 12, 30) + timedelta(days=i), cats[i % 7]) for i in range(6)])
    sets.append([{"loanId": "X", "status": "returned", "issueDate": "bad", "returnedDate": "2026-01-02T10:00:00Z"}, {"status": "active", "issueDate": "2026-12-12"}])
    sets.append([])
    cases = []
    for idx, ls in enumerate(sets):
        for today in (date(2026, 12, 12), date(2026, 12, 28), date(2027, 1, 4), date(2026, 3, 2)):
            cases.append({"set": idx, "today": today.isoformat(), "expect": compute_stats(ls, today)})
    (out / "stats.json").write_text(json.dumps({"sets": sets, "cases": cases}, indent=1, sort_keys=True) + "\n", encoding="utf-8")


def export_stages(out: pathlib.Path) -> None:
    """add_custom_stage's suggestion core (resolve_topics + suggest_stage + resources) over a seeded synthetic catalog, with no
    content/chapters packs (the device corpus has only titles and topics)."""
    import random

    from app.roadmaps.suggest import Corpus, suggest_stage

    rng = random.Random(5)
    topic_rows = [
        {"slug": "programming", "name": "Programming", "aliases": ["coding", "software development"], "parent": ""},
        {"slug": "python", "name": "Python", "aliases": ["python3", "py"], "parent": "programming",
         "freeResources": [{"label": "Python tutorial", "url": "https://docs.python.org/3/tutorial/"}]},
        {"slug": "cpp", "name": "C++", "aliases": ["cplusplus"], "parent": "programming"},
        {"slug": "machine-learning", "name": "Machine Learning", "aliases": ["ml", "deep learning"], "parent": "artificial-intelligence-ml",
         "freeResources": [{"label": "Course", "url": "https://example.org/ml"}, {"label": "Notes", "url": "https://example.org/notes"}]},
        {"slug": "artificial-intelligence-ml", "name": "Artificial Intelligence", "aliases": ["ai"], "parent": ""},
        {"slug": "databases-data", "name": "Databases", "aliases": ["database", "sql", "rdbms"], "parent": ""},
        {"slug": "kubernetes", "name": "Kubernetes", "aliases": ["k8s"], "parent": "networks-and-security"},
        {"slug": "networks-and-security", "name": "Networks and Security", "aliases": ["networking", "network security"], "parent": ""},
        {"slug": "poetry", "name": "Poetry", "aliases": ["verse", "poems"], "parent": "literature"},
        {"slug": "literature", "name": "Literature", "aliases": ["fiction"], "parent": ""},
        {"slug": "indian-history", "name": "Indian History", "aliases": ["history of india"], "parent": "history"},
        {"slug": "history", "name": "History", "aliases": [], "parent": ""},
        {"slug": "statistics", "name": "Statistics", "aliases": ["stats", "probability"], "parent": "mathematics"},
        {"slug": "mathematics", "name": "Mathematics", "aliases": ["maths", "math"], "parent": ""},
    ]
    slugs = [r["slug"] for r in topic_rows]
    words = {"python": ["Python", "Programming", "Scripts"], "cpp": ["C++", "Templates", "Systems"], "machine-learning": ["Machine", "Learning", "Neural", "Networks"],
             "databases-data": ["Database", "SQL", "Design", "Systems"], "kubernetes": ["Kubernetes", "Cloud", "Native"],
             "poetry": ["Poems", "Verse", "Collected"], "indian-history": ["India", "History", "Empire"], "statistics": ["Statistics", "Probability", "Methods"]}
    rows, titles = [], []
    for i in range(90):
        slug = rng.choice(list(words))
        t = " ".join(rng.sample(words[slug], k=min(len(words[slug]), rng.randint(2, 3)))) + f" {rng.choice(['Guide', 'Handbook', 'Essentials', 'in Practice', 'Basics', 'Advanced'])}"
        extra = [slugs.index(rng.choice(slugs))] if rng.random() < 0.3 else []
        rows.append([f"T{i}", t, rng.choice(["A. Rao", "B. Singh", "C. Das"]), rng.choice([None, *range(1996, 2027)]), rng.randint(1, 6), rng.randint(0, 4),
                     [0], sorted({slugs.index(slug), *extra})])
        titles.append(t)
    catalog = {"cols": ["id", "title", "authors", "year", "copies", "issuable", "depts", "topics"], "rows": rows, "depts": ["Computer Science"], "topics": slugs}
    corpus = Corpus.build(catalog, [], [], topic_rows)
    stage_titles = ["Python basics", "Learning Python programming", "C++ templates", "Machine learning", "deep learning with neural networks", "SQL and databases",
                    "Kubernetes", "k8s operations", "Poems and verse", "History of India", "Probability", "stats methods", "Quantum gravity", "Underwater basket weaving",
                    "AI", "networking security", "x1", "Python & SQL", "Databases", "coding", "C# generics", "ML", "Empire", "Statistics for Economics", "Ordinary differential equations"]
    cases = []
    for st in stage_titles:
        for year in (2026, 2031):
            topics = corpus.resolve_topics(st)
            res = suggest_stage({"title": st, "description": "", "topics": topics}, corpus, year, topics=topics)
            resources = []
            for slug in topics:
                resources += [r for r in (corpus.topic_rows.get(slug) or {}).get("freeResources") or [] if r not in resources]
            cases.append({"title": st, "year": year, "topics": topics, "suggested": res.suggested, "coverage": res.coverage,
                          "freeResources": resources[:5], "candidates": [[c.id, c.score] for c in res.candidates]})
    (out / "stages.json").write_text(json.dumps({"catalog": catalog, "topicRows": topic_rows, "cases": cases}, indent=1, sort_keys=True) + "\n", encoding="utf-8")


def export_assistant(out: pathlib.Path) -> None:
    """The two golden worlds (packs incl. the trained `assistant` pack) and what the Python baseline answers to the 123 golden
    questions: slots, typo repair, BM25 top docs, quantised intent probabilities and the final response summary."""
    import gzip
    import time

    sys.path.insert(0, str(HERE.parents[1]))
    from app.assistant import golden
    from app.assistant.classifier import features
    from app.assistant.devpacks import real_packs
    from app.assistant.index import DictPackReader, IndexHolder
    from app.assistant.lexicon import toks
    from app.assistant.packbuild import build_assistant_pack, predict_quantized
    from app.assistant.service import Assistant
    from tests.v9_golden_world import world

    worlds, expected = {}, {}
    for name, packs in (("mock", world()), ("real", real_packs())):
        packs = {**packs, "assistant": build_assistant_pack(packs)}
        worlds[name] = packs
        holder = IndexHolder(DictPackReader({k: v for k, v in packs.items() if k != "assistant"}), exclude=golden.exclusion_set())
        ix = holder.get()
        bot = Assistant(holder)
        row = packs["assistant"]["rows"][0]
        rows = []
        for k, g in enumerate(golden.load(name)):
            bot.limiter = type(bot.limiter)(10**9, 10**9)
            q = g["q"]
            sl = ix.lexicon.extract(q)
            probs = predict_quantized(row, features(sl.masked))
            resp = bot.ask("golden", q, g.get("context"), now=1_000_000.0 + k)
            hits = ix.retriever.search(q, 5)
            rows.append({
                "q": q, "context": g.get("context"), "expect": g["expect"],
                "tokens": toks(q), "corrected": sl.corrected.split(" ") if sl.corrected else [], "masked": sl.masked,
                "slots": {"titleIds": sl.title_ids, "titleExact": sl.title_exact, "topic": sl.topic, "roadmap": sl.roadmap, "stage": sl.stage,
                          "club": sl.club, "week": sl.week, "chapterN": sl.chapter_n, "callno": sl.callno, "terms": sl.terms, "words": sl.words,
                          "topicWords": sl.topic_words},
                "bm25": [[h.doc.id, round(h.score, 6)] for h in hits],
                "probs": [[i, round(x, 6)] for i, x in probs[:3]],
                "float": {"intent": resp["intent"], "p": resp["confidence"], "fallback": resp["fallback"], "clarify": resp["clarify"],
                          "decline": resp["decline"], "notHeld": resp["notHeld"], "guardDrops": resp["guardDrops"],
                          "kinds": [p["type"] for p in resp["answer"]],
                          "titleIds": [i["titleId"] for p in resp["answer"] if p["type"] == "titles" for i in p["items"]],
                          "citations": [c["id"] for c in resp["citations"]], "chips": [c["action"]["type"] for c in resp["chips"]],
                          "context": resp["context"]},
            })
        expected[name] = rows
    raw = json.dumps(worlds, separators=(",", ":"), sort_keys=True, ensure_ascii=False).encode("utf-8")
    (out / "assistant-world.json.gz").write_bytes(gzip.compress(raw, 9, mtime=0))
    (out / "assistant-golden-expected.json").write_text(json.dumps(expected, indent=1, sort_keys=True, ensure_ascii=False) + "\n", encoding="utf-8")


SECTIONS = {"pack": export_pack, "renewal": export_renewal, "notices": export_notices, "stats": export_stats, "stages": export_stages, "assistant": export_assistant}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--only", choices=sorted(SECTIONS))
    ap.add_argument("--out", default=str(OUT))
    a = ap.parse_args(argv)
    out = pathlib.Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    for name, fn in SECTIONS.items():
        if a.only in (None, name):
            fn(out)
            print(f"wrote {name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
