# Free-edition ledger (plan: docs/handoff/plans/FREE-EDITION.md)

Branch sanjay-code/bold-hypatia-gvqf84, base be5c787. Baseline gates before F1: jest 754 passed 1 skipped (9 snapshots); backend pytest 612 passed 12 skipped.
Verify scratch: venv at /tmp/claude-0/s/577446682769/scratchpad/venv.

## Tasks
- F1: complete. edition-manifest.json (20 features), FUTURE.md generated from it (`node scripts/free-edition-audit.cjs --write-future`), audit `--manifest-only`, Jest `__tests__/editionManifest.test.ts` (3 passed). The audit caught a wrong path during the task (fixed).
