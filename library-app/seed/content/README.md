# Mock content seeds

Home of the mock content of phases V6 (clubs, articles, podcasts, events, Tech Weekly), V7 (reels) and V8 (roadmaps).
Each lane puts its files in its own folder: `v6/`, `v7/`, `v8/`. Nothing else is shared.

## File format

`seed/content/<lane>/<type>.json` is a JSON list of rows of one content type. The type is the file name:
`club`, `article`, `podcast`, `event`, `reel`, `roadmap`, `weeklyIssue`, `topic`, `titleContent`
(plural names such as `clubs.json` also work). A file may instead be an object `{ "<type>": [rows], ... }`.

Rules, enforced by `backend/scripts/seed_content.py`:

- every row has `isMock: true` (so "Remove all sample content" can take it away in one click);
- every `titleId` is a real Title_ID of the catalog (`data/titles.csv`); an unknown id fails the dry run;
- rows pass the same validators as the admin import (`cms.service.import_items`).

## Loading

```
python backend/scripts/seed_content.py                       # dry run (default): validates everything in memory, writes nothing
python backend/scripts/seed_content.py --apply               # emulator only: imports as drafts
python backend/scripts/seed_content.py --apply --publish     # imports and publishes
```

`--apply` needs `FIRESTORE_EMULATOR_HOST` and has no project target at all (mock content never goes to a real project). The console's "Load sample data" loads these folders too,
after `seed/fixtures/cms-content`.
