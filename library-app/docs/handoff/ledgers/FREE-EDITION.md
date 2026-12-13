# Free-edition ledger (plan: docs/handoff/plans/FREE-EDITION.md)

Branch sanjay-code/bold-hypatia-gvqf84, base be5c787. Baseline gates before F1: jest 754 passed 1 skipped (9 snapshots); backend pytest 612 passed 12 skipped.
Verify scratch: venv at /tmp/claude-0/s/577446682769/scratchpad/venv.

## Tasks
- F1: complete. edition-manifest.json (20 features), FUTURE.md generated from it (`node scripts/free-edition-audit.cjs --write-future`), audit `--manifest-only`, Jest `__tests__/editionManifest.test.ts` (3 passed). The audit caught a wrong path during the task (fixed).
- F2: complete. config/edition.ts, app.config.ts production+full guard (ALLOW_FULL_EDITION), eas.json/.env.example default free, global describeEdition (jest.setup.ts), test:full. Gates: jest free 765 passed, test:full 765 passed (9 snapshots), tsc clean. Ruling: test:full also sets EXPO_PUBLIC_APP_ENV=development because app.config.ts runs the build guard on import and unset APP_ENV is production (fail closed) — keeps the guard strict — none.
- F3: complete. backend/app/edition.py, Settings.edition (+ free rejects BREVO_API_KEY, PACKS_BUCKET, ASSISTANT_MODEL_DIR), build_router(edition) (free: no loans/requests/custom-stage/insights/assistant/tech-weekly-draft routes, no /internal), InAppNotifier, conftest full_only/free_only markers, tests/test_edition.py. 60 parked-route tests marked full_only. Gates:  free: 560 passed, 73 skipped, 1 warning in 26.53s; full: 620 passed, 13 skipped, 1 warning in 30.82s; Ruling: free Settings reject PACKS_BUCKET now; the sample loader (npm run seed:samples sets PACKS_BUCKET) is repaired in F5/F21 when FirestorePackStorage exists — none.
