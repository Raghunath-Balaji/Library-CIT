# Integration (I1-I10) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Merge the other account's V5 (Explore/search/title info), V11 (renew, reminders, notices, push) and V10 (loans-only dashboard) work into our branch, then close the gaps found in the completion plan section 2 (I3 a-h).

**Architecture:** Two `git merge --no-ff` commits of pinned SHAs onto `sanjay-code/bold-hypatia-gvqf84` (no rebase, no force, no `claude/*` writes), each followed by the full gate set. Then one commit per fix task. Everything stays on emulator/mock data; the visual look and flow of existing screens stay unchanged.

**Tech Stack:** Expo/React Native + NativeWind, Jest (jest-expo), Firebase emulators (firestore/auth/storage), FastAPI + pytest (scratchpad venv), MiniSearch, expo-notifications.

**Spec:** `/tmp/claude-0/s/577446682769/scratchpad/completion-plan.md` section 2 (and section 8 for C-rulings, C15); `library-app/docs/handoff/HANDOFF.md`.

## Global Constraints

- Merge pinned SHAs exactly: `7b2f9736ab61dc4b8d54ddf5308b8e9597c9edde` then `a49f69f4638145ca0072e5bad53216a8ea8457ea`. `git fetch origin` first. Never push to or modify `claude/*`. No rebase, no force-push. Rejected push: fetch and merge FETCH_HEAD.
- Conflicts: keep both sides' intent. `infra/README.md` order: V4 CMS, V11 ops, V11 push, V10 nightly (each section once).
- Regenerate `package-lock.json` with `npm install` (never hand-edit).
- Existing frontend look and flow unchanged beyond the listed entries. 9 admin snapshots must remain unchanged (unless the plan states an additive row).
- Open-path read budget stays cold 6 / warm 5 (`openPath.emulator.test.ts`).
- Emulator/mock data only; never run anything against a real project; import scripts keep their emulator guard.
- Exactly 3 Cloud Scheduler jobs: `morning`, `nightly`, plus the third existing budget slot named in infra/README (verify when editing; fold publish-due into morning and nightly).
- Never commit node_modules, .env, secrets, generated rules files, large generated outputs. No `git add -A`.
- Commit trailers after a blank line: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01RtGcgzRy2tYL2bdUQVUjsJ`. Push after every task, retry up to 4 times (helper: `/tmp/claude-0/s/577446682769/scratchpad/cp.sh "msg" files...`).
- A task whose gate fails twice: stop that task and report. Mark anything unrunnable NOT RUN.

## Gates (G)

Run from `/home/user/books-summary/library-app/frontend` unless noted; PYTHON = `/tmp/claude-0/s/577446682769/scratchpad/venv/bin/python`.
- G1 `npx jest` (snapshots 9, none obsolete/changed) ; G2 `npx tsc --noEmit`
- G3 `npm run test:rules` ; G4 `npm run test:rules:storage` ; G5 `npm run test:emulator`
- G6 backend: `cd ../backend && $PYTHON -m pytest -q` ; G7 `PYTHON=$PYTHON npm run test:import:emulator`
- Baselines before merging (ledger V4): jest 497/58 suites/9 snapshots, rules 120, storage 11, emulator 81/10 suites, pytest 346 passed 8 skipped, import:emulator 8.

## Review Focus

- Double renew of the same loan by two concurrent calls: exactly one succeeds, the other gets `already_renewed` (test in I5).
- `config/rules` with out-of-range or missing values (e.g. `maxRenewals` 0, `loanDays` 0): form blocks save, server returns 422, `OpsRules.from_doc` falls back to defaults (I6).
- Title with no content/chapters pack row: info screen shows the coverage line, does not crash, no blank sections (I8).
- Publish-due run twice in one day by morning and nightly: second run publishes nothing, no duplicates (I3).
- Notification prefs missing on a user doc: switches default to on and saving writes only `notificationPrefs` (I7).

---

### Task I1: Merge `7b2f973` (V5 + V11 + V10)

**Files:** merge commit; conflict candidates `library-app/infra/README.md`, `docs/handoff/*`, `frontend/package.json`, `package-lock.json`, `types/index.ts`, `firestore.rules.tmpl`, `firestore.indexes.json`.
**Interfaces:** Produces: ours + `explore/*`, `notifications/*`, `dashboard/*`, `services/search/*`, `backend/app/ops/*`, `/internal/jobs/morning|nightly`, `POST /v1/loans/{id}/renew`.

- [ ] Step 1: `git fetch origin`; `git cat-file -t` both SHAs is `commit`; record baseline `git rev-parse HEAD` (7eeba53) and that `git status` is clean.
- [ ] Step 2: `git merge --no-ff 7b2f9736ab61dc4b8d54ddf5308b8e9597c9edde -m "merge: V5 explore/search, V11 renew+notices, V10 dashboard (claude/v10-dashboard 7b2f973)"` with trailers; resolve conflicts keeping both sides; lock via `npm install` if needed.
- [ ] Step 3: `npm ci`-equivalent check: `npm install` then `git diff --stat package-lock.json` is limited to the new deps; run G1-G7. Expected: all pass (jest >= 497 plus theirs, rules >= 124, 9 snapshots unchanged).
- [ ] Step 4: Fix real failures (systematic-debugging), re-run failed gate. Commit the merge (and a separate `fix:` commit only if code changes beyond conflict resolution), push.

### Task I2: Merge `a49f69f` (push registration)

**Files:** merge commit; conflict candidates `infra/README.md`, `frontend/package.json`, lock, `app.config.ts`, `StudentMapScreen.tsx`, `rules.tmpl`, `rules.test.ts`, `types/index.ts`.
**Interfaces:** Produces: `services/pushService.ts`, `services/pushRuntime.ts`; both branches' duplicate files (`loanRenewal.ts`, `notificationRepository.ts`, `search/*`) must end up identical or merged by hand.

- [ ] Step 1: `git merge --no-ff a49f69f4638145ca0072e5bad53216a8ea8457ea -m "merge: V11 push registration (claude/v11-push a49f69f)"`; resolve keeping both intents (README sections: one copy of each).
- [ ] Step 2: run G1-G7; fix real failures; commit and push.

### Task I3: Scheduler = exactly 3 jobs

**Files:** Modify `backend/app/api/internal/__init__.py`, `backend/app/ops/service.py`, `infra/README.md`; Test `backend/tests/test_jobs.py` (new).
**Interfaces:** Produces: `run_morning(store, notifier, now, cms=None) -> dict` also returns `publishedDue: list[str]`; `run_nightly(store, now, cms=None) -> dict` runs stats + publish-due (+ shelf-model hook and Monday weekly-draft / Sunday recap as documented no-op hooks, not built). `/internal/jobs/publish-due` stays but requires admin (`require_roles("admin")`) for manual use.

- [ ] Step 1: Write failing tests: `test_morning_runs_publish_due` (a due scheduled item is published after `/jobs/morning`), `test_nightly_runs_publish_due`, `test_publish_due_twice_is_noop` (second call publishes `[]`), `test_manual_publish_due_requires_admin` (scheduler OIDC token gets 401/403 or editor 403).
- [ ] Step 2: Run them, expect FAIL.
- [ ] Step 3: Implement the fold in the two job routes; keep response shapes backward compatible (add keys only).
- [ ] Step 4: Rewrite the Scheduler section of `infra/README.md` to list exactly 3 jobs with their schedule (IST) and what each calls; delete mentions of a separate publish-due job.
- [ ] Step 5: G6 passes; commit+push.

### Task I4: React.lazy boundaries for Explore, Notices, Dashboard

**Files:** Modify `frontend/src/screens/StudentMapScreen.tsx`; Test `frontend/src/screens/__tests__/studentMapLazy.test.tsx`.
**Interfaces:** Consumes: `ExploreStack`, `NotificationsScreen`, `DashboardScreen` default or named exports (wrap named with `.then(m => ({default: m.X}))`). Produces: three `React.lazy` components inside `<Suspense fallback={<Text>Loading...</Text>}>`.

- [ ] Step 1: Measure web export size before (`npx expo export --platform web` into scratchpad dir, record total JS bytes and chunk count; NOT RUN if export cannot run offline).
- [ ] Step 2: Failing test: opening Explore renders the fallback first, then the Explore content (use the V4 T15 jest mock pattern for `import()`); same for Notices and Dashboard.
- [ ] Step 3: Convert static imports to `React.lazy`; no look change.
- [ ] Step 4: G1 (9 snapshots unchanged), G2; re-measure the export and record before/after in the ledger. Commit+push.

### Task I5: Renew as a store transaction

**Files:** Modify `backend/app/cms/store.py` (add `transaction(fn)` to `CmsStore` and `MemoryStore`), `backend/app/cms/firestore_store.py` (Firestore transaction), `backend/app/ops/service.py`; Test `backend/tests/test_ops.py`, `backend/tests/test_renew_emulator.py` (marked `emulator`).
**Interfaces:** Produces: `CmsStore.transaction(fn: Callable[[StoreTx], T]) -> T`, where `StoreTx` has `get(col, id)`, `set(col, id, data, merge=False)`; `renew_loan(...)` reads the loan, plans and writes loan/book/request/availability/audit inside one transaction; notifier is called after commit.

- [ ] Step 1: Failing tests: memory-store `test_renew_twice_second_rejected`; emulator `test_concurrent_renew_one_wins` (two threads call `renew_loan` on the same loan; exactly one result, the other raises `RenewError("already_renewed")`; `renewals == 1`).
- [ ] Step 2: Run, expect the emulator test to FAIL (or flake) before the fix.
- [ ] Step 3: Implement `transaction` for both stores (Memory: lock-guarded; Firestore: `client.transaction()` with `@firestore.transactional`); move the renew body into the transaction (pending-request query stays outside only if it cannot be inside; document the ruling).
- [ ] Step 4: G6 and G7 pass; commit+push.

### Task I6: Loan rules in the V4 settings screen

**Files:** Create `frontend/src/cms/specs/loanRules.ts`; Modify `frontend/src/cms/specs/index.ts`, `frontend/src/features/admin/cms/SettingsScreen.tsx`, `frontend/src/cms/settingsMap.ts`, `backend/app/cms/specs.py` (+registry), settings route/service in `backend/app/cms/service.py` and the cms routes, `backend/app/ops/core.py` (OpsRules bounds); Test `frontend/src/cms/__tests__/loanRules.test.ts`, `backend/tests/test_cms_loan_rules.py`, shared fixtures in the existing cms fixtures folder (valid + invalid).
**Interfaces:** Produces: spec `loanRules` (collection `config`, naturalKey `rules`) with number fields `loanDays` 1-60, `renewalDays` 1-30, `maxRenewals` 0-3, `reminderLeadDays` 0-7, `overdueRepeatDays` 1-30, `overdueMaxNotices` 0-10; `cmsApi.saveLoanRules(value)`; `cmsRepository.loadLoanRules()`. Settings screen shows a second "Loan rules" section with its own Save button (existing app-settings form unchanged).

- [ ] Step 1: Failing tests: shared fixtures `loan-rules-valid.json`, invalid cases `loanDays: 0`, `maxRenewals: 9`, missing field; TS and Python both accept/reject identically (follow the existing parity test pattern); screen test: edit `maxRenewals` and save calls `cmsApi.saveLoanRules`; invalid value shows an error and does not call.
- [ ] Step 2: Run, expect FAIL.
- [ ] Step 3: Implement spec both sides, route `PUT /v1/cms/settings/loan-rules` (admin only) writing `config/rules` with audit entry, and the form section.
- [ ] Step 4: G1, G2, G6, G3 (rules unchanged) pass; the settings snapshot, if any, stays unchanged. Commit+push.

### Task I7: Notification preference switches

**Files:** Modify `frontend/src/features/dashboard/DashboardScreen.tsx` (prefs block), `frontend/src/services/notificationRepository.ts` (or `statsRepository.ts`; add `getNotificationPrefs`, `setNotificationPrefs`), `types/index.ts`; Test `frontend/src/features/dashboard/__tests__/dashboard.test.tsx`, rules test addition if the existing rule is not already covered.
**Interfaces:** Produces: `getNotificationPrefs(): Promise<{push: boolean; email: boolean}>` (defaults true/true when absent), `setNotificationPrefs(p: {push: boolean; email: boolean}): Promise<void>` writing only `users/{uid}.notificationPrefs`.

- [ ] Step 1: Failing tests: switches testIDs `pref-push`, `pref-email` render defaults on; toggling calls `setNotificationPrefs` with the merged object; failure reverts the switch.
- [ ] Step 2: Implement; the backend notifier already honours `notificationPrefs` (verify with a pytest, add if missing).
- [ ] Step 3: G1, G2, G3, G6 pass; commit+push.

### Task I8: Title info shows V4 content packs

**Files:** Modify `frontend/src/features/explore/TitleInfoScreen.tsx`; Create `frontend/src/services/contentRepository.ts`; Test `frontend/src/features/explore/__tests__/titleInfo.test.tsx`, `frontend/src/services/__tests__/contentRepository.test.ts`.
**Interfaces:** Produces: `getTitleContent(titleId: string): Promise<{summary?: string; hook?: string; bestFor?: string; keyTopics?: string[]; chapters?: string[]; coverage: 'full' | 'summary' | 'catalog'}>` using the `content` pack (and lazily the `chapters` pack) via the existing pack cache; topics display via the `topics` pack names, falling back to slug text. Screen renders summary, key topics, chapters list; when absent shows the coverage line: catalog-only ("Catalog details only. Summary and chapters not imported yet.") or summary-only ("Contents list not yet imported.").

- [ ] Step 1: Failing tests (mock pack source): full title shows summary + 3 chapters + topics; summary-only shows the contents-not-imported line; catalog-only shows the catalog line; pack fetch failure shows the catalog line and no crash.
- [ ] Step 2: Implement repository and screen change (additive; existing sections untouched).
- [ ] Step 3: G1 (explore tests), G2; run against the V4 mock seed content in the emulator import if feasible; commit+push.

### Task I9: ISBN decision

**Files:** none unless the check passes.
- [ ] Step 1: Check whether `isbn13` is a small additive pack column (the catalog builder, schema stays 1, parity tests, sha change, queryParse). The completion plan places it in the search-upgrade phase (B) with ISBN-10/13 normalisation, pack size re-measurement and topic aliases. Default ruling: leave it for the search-upgrade phase; record that ruling and reason in the ledger. Only if it needs under ~20 lines in the catalog pack builder plus one test, do it as its own commit.

### Task I10: Final gates, smoke, docs

**Files:** Create `library-app/docs/handoff/plans/INTEGRATION.md`, `library-app/docs/handoff/ledgers/INTEGRATION.md` (copies of this plan and ledger); Modify `library-app/docs/handoff/HANDOFF.md` status table (V5 merged partial, V10 loans-only subset, V11 merged; list what remains), next-steps section.

- [ ] Step 1: Re-run G1-G7 once more on the final HEAD; record numbers. Run the web export build as a smoke if possible (NOT RUN otherwise).
- [ ] Step 2: Copy plan and ledger, update HANDOFF, commit (docs files only) and push. Verify `git status` clean and `git log origin/<branch>` equals HEAD.

## Self-Review

Coverage vs section 2: merges (I1, I2), I3-a (I3), b (I4), c (I5), d (I6), e (I7), f (I1, I2, I10 gates), g (I8), h (I10); ISBN (I9). Renamed from the completion plan's lettering only. Signatures are used consistently (`transaction`, `run_morning`, `getTitleContent`). The plan deliberately leaves bodies to the implementer.
