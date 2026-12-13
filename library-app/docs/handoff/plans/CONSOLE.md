# Test Console, Sample-Data Loader and Parallel-Lane Scaffold Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** One plain, dev-only screen (opened from one button on the student map and one row in the admin profile tab) that lets the owner log in as each seeded identity, load and clear sample data, run the scheduled jobs, see a registry-generated feature list with Open buttons and run health checks; plus a scaffold so V6 to V9 can be built in parallel without editing the same files.

**Architecture:** A pure fail-closed flag (`resolveTestConsole`, mirrored in `app.config.ts`) gates every entry point; the console is a lazy chunk. Backend dev routes (`/v1/dev/*`) are registered only when `APP_ENV=dev`, and each also needs `FIRESTORE_EMULATOR_HOST` and the admin role; they wrap an in-process sample loader (`app/samples/`) that reuses the real importers, placement script, CMS `import_items` and the ops jobs. Parallel safety comes from per-lane files (`features/explore/lanes/vN.ts`, `features/console/registry/vN.ts`, `services/search/kinds/vN.ts`, `app/packs/kinds/vN.py`, `app/api/v1/lanes/vN.py`, `seed/content/vN/`) that the scaffold creates once and each lane then owns completely, so shared files are never touched again except append-only marked sections.

**Tech Stack:** Expo/React Native + NativeWind (no `StyleSheet.create`), Jest (jest-expo), Firebase emulators (firestore/auth/storage), FastAPI + pytest (scratchpad venv). No new libraries.

**Spec:** `/tmp/claude-0/s/577446682769/scratchpad/completion-plan.md` section 5 (test console) and section 3 item S plus section 7 (parallel-safety rules); `library-app/docs/handoff/HANDOFF.md`; `design/03-integration-v2-MASTER.md` sections 5 (CMS), 7 (screens), 8.1 (seed folder and `seed_content.py`); `ledgers/INTEGRATION.md`.

## Global Constraints

- Working repo `/home/user/books-summary`, branch `sanjay-code/bold-hypatia-gvqf84`, start HEAD `d1ea5fc`. App in `library-app/`. Do NOT modify `books/`, `data/`, `scripts/` or root `*.md`; never touch `/home/user/raghunath-balaji/library-cit`.
- Existing frontend look and flow unchanged beyond the new entries. The 9 admin snapshots may change only by the added "Test console" row (record insertions, 0 deletions, and only when the flag is on in that test); report the diff. All new UI plain NativeWind, functional components and hooks, no `StyleSheet.create`. No new libraries.
- Mock/emulator data only. Every loader, script and route refuses non-emulator targets; the explicit non-emulator flags of the existing scripts are never passed. `load_samples.py` has no non-emulator path at all.
- The console is absent from release: `EXPO_PUBLIC_TEST_CONSOLE` must be exactly `'true'`, `EXPO_PUBLIC_APP_ENV` must be `development` or `preview`, and `__DEV__` must be true. `app.config.ts` throws at build time for `production` or unset env with the flag on.
- Backend dev routes do not exist (404) unless `APP_ENV=dev`; with `APP_ENV=dev` but no `FIRESTORE_EMULATOR_HOST` they answer 404 `not_available`; they need role admin (401 or 403 otherwise).
- Sample tagging: CMS content keeps `isMock: true` (existing `remove_samples`); every other sample doc gets `isSample: true` and `sampleSet: "console"`. Clear removes only tagged docs, docs derived from them (notifications whose `loanId` is a sample loan, `userStats`/leaderboard rows of the sample student uids) and restores the books they held. The real catalog and placement are never removed.
- Open-path read budget stays cold 6 / warm 5. Entry chunk must not grow by more than a few hundred bytes; the console is a lazy chunk.
- Parallel-safety rules (completion plan section 7): a lane edits only its own folders and own ledger; shared files (`firestore.rules.tmpl`, `firestore.indexes.json`, `package.json`/lock, `app/api/internal/__init__.py`, `infra/README.md`, `HANDOFF.md`) take append-only edits inside marked sections `// --- V6 begin ---` / `// --- V6 end ---` (or `# ...`); `firestore.indexes.json` and `package.json` take appended entries only; each lane pushes only its own branch; emulator ports per lane.
- Commits: `git add` only the task's files, never `-A`; message ends after a blank line with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01RtGcgzRy2tYL2bdUQVUjsJ`; push after every task with `/tmp/claude-0/s/577446682769/scratchpad/cp.sh "msg" files...` (retries 4 times, merges FETCH_HEAD, never force). Never commit node_modules, `.env`, secrets, generated rules, large outputs. A task whose gate fails twice: stop it and report. Unrunnable checks are recorded NOT RUN.

## Gates (G)

From `/home/user/books-summary/library-app/frontend` unless noted; PYTHON=`/tmp/claude-0/s/577446682769/scratchpad/venv/bin/python`.
G1 `npx jest` (9 snapshots) · G2 `npx tsc --noEmit` · G3 `npm run test:rules` · G4 `npm run test:rules:storage` · G5 `npm run test:emulator` · G6 `cd ../backend && $PYTHON -m pytest -q` · G7 `PYTHON=$PYTHON npm run test:import:emulator`.
Baseline (ledger INTEGRATION I10): jest 542 passed / 69 suites / 9 snapshots; tsc 0; rules 124; storage 11; emulator 82 / 11 suites; import:emulator 9; pytest 394 passed 9 skipped. Each task runs the gates its files can affect (named per task); the final task runs all seven.

## Review Focus

- Flag set to `'true'` in a production or unset app env, or with `__DEV__` false: console stays off and `assertSafeBuild` throws for production (C1).
- `/v1/dev/*` under `APP_ENV=prod`: 404 for every route and method, including unauthenticated calls (C3).
- Load sample data twice, and clear twice: second run changes nothing and reports zero writes (C6).
- A student clicks through a sample loan (approve, return) and then presses Clear: books and availability counters end consistent, real catalog untouched (C5).
- Seed file that names a non-existent `titleId` or lacks `isMock: true`: `seed_content.py` dry run fails with a clear message (S3).
- Registry drift: a route key added to `ExploreStack` without a registry row fails a test (S1).

---

## Phase T-C: Test console and sample-data loader

### Task C1: Dev-only flag and fail-safe app config

**Files:**
- Create: `frontend/src/config/testConsoleFlag.ts`, `frontend/src/config/__tests__/testConsoleFlag.test.ts`
- Modify: `frontend/src/config/env.ts` (add `TEST_CONSOLE`), `frontend/app.config.ts` (`assertSafeBuild`), `frontend/__tests__/appConfig.test.ts`

**Interfaces:** Produces `resolveTestConsole(input: { flag: string | undefined; appEnv: AppEnv; isDev: boolean }): { enabled: boolean; error?: string }` (imports `AppEnv` from `devLoginFlag.ts`); `APP_CONFIG.TEST_CONSOLE: boolean`.

- [ ] Step 1: Write failing tests. `resolveTestConsole`: enabled for `{flag:'true', appEnv:'development', isDev:true}` and `preview`; disabled with an `error` for production, for `isDev:false`; disabled without error for each flag in `['TRUE','1','',undefined,'false',' true']`. `assertSafeBuild(env({EXPO_PUBLIC_TEST_CONSOLE:'true'}))` throws /test console/i for unset env and for production; does not throw for development; does not throw for production with flag unset or `'false'`.
- [ ] Step 2: Run `npx jest src/config __tests__/appConfig.test.ts` and see RED.
- [ ] Step 3: Implement `testConsoleFlag.ts` (same shape as `resolveDevQuickLogin`), wire `TEST_CONSOLE` in `env.ts` (log the error with `console.error` like the dev-login flag), and extend `assertSafeBuild` in `app.config.ts` with the new throw (keep the existing dev-login behaviour).
- [ ] Step 4: Run the same command, GREEN; run G2.
- [ ] Step 5: Commit `feat(console): dev-only test console flag, fail-closed like dev login` (G1 also run).

### Task C2: Registry and plain feature types

**Files:**
- Create: `frontend/src/features/console/types.ts`, `registry/core.ts`, `registry/v6.ts`, `registry/v7.ts`, `registry/v8.ts`, `registry/v9.ts`, `registry/later.ts`, `registry/index.ts`, `__tests__/registry.test.ts` (all under `features/console/`)

**Interfaces:** Produces
```ts
export type FeatureStatus = 'built' | 'partial' | 'not built';
export type ConsoleHost = 'student' | 'admin';
export type ConsoleTarget = 'explore' | 'explore:search' | 'explore:title' | 'explore:dashboard' | 'notices' | 'collections'
  | 'admin:cms' | 'admin:shelf-tools' | 'admin:labels' | `explore:${string}`;
export interface FeatureRow { id: string; name: string; phase: string; status: FeatureStatus; howToTry: string; host?: ConsoleHost; target?: ConsoleTarget; }
export const ALL_FEATURES: FeatureRow[]   // registry/index.ts: core, v6, v7, v8, v9, later concatenated in that order
```
`registry/core.ts` exports `CORE_ROWS` (built: Explore and search `explore:search`, Title info `explore:title` (opens sample title T1326), Notices `notices`, Dashboard `explore:dashboard`, Renewals and loans `collections`, Shelf tools and audit `admin:shelf-tools`, QR labels `admin:labels`, Content and settings CMS `admin:cms`; partial where the ledgers say partial). `v6.ts` exports `V6_ROWS` (Clubs, Tech Weekly: not built), `v7.ts` Reels, `v8.ts` Roadmaps and Book requests, `v9.ts` Assistant, `later.ts` Reviews moderation; every not-built row has no `target` and `howToTry` starting "Not built yet".

- [ ] Step 1: Write `registry.test.ts`: ids unique and kebab-case; every row has non-empty name, phase, howToTry; status is one of the three; rows with `target` starting `admin:` have `host: 'admin'`, others `'student'`; not-built rows have no target; the not-built list contains exactly Clubs, Tech Weekly, Reels, Roadmaps, Book requests, Assistant, Reviews moderation; built-with-target count is at least 8.
- [ ] Step 2: RED (module missing). Step 3: implement the files. Step 4: GREEN, G2.
- [ ] Step 5: Commit `feat(console): feature registry with per-lane row files`.

### Task C3: Dev backend routes (health and jobs) behind the emulator guard

**Files:**
- Create: `backend/app/api/v1/dev.py`, `backend/tests/test_dev_routes.py`
- Modify: `backend/main.py` (include the router only when `dev`)

**Interfaces:** Consumes `require_admin`, `get_store`, `get_notifier`, `get_now`, `get_optional_cms_service`, `run_morning`, `run_nightly_stats`, `publish_due_step`. Produces `router` with `GET /health`, `POST /jobs/{name}` (`name` in `morning|nightly|publish-due`; unknown 404 `unknown_job`), mounted at `/v1/dev`; dependency `require_dev_emulator(settings) -> None` raising `HTTPException(404, "not_available")` when `FIRESTORE_EMULATOR_HOST` is unset. `GET /v1/dev/health` returns `{appEnv, project, firestore: {ok, detail}, auth: {ok, detail}, rules: {version, sha256, source}, packs: {...manifest versions or null}}`; each probe catches its own error so one failure does not hide the others. Rules version = `rules_version = 'N'` line plus first 12 hex of sha256 of the generated `firestore.rules` if present else `firestore.rules.tmpl`.

- [ ] Step 1: Tests (FastAPI TestClient, `make_settings`): with `app_env="prod"` every one of `GET /v1/dev/health`, `POST /v1/dev/jobs/morning|nightly|publish-due` and `POST /v1/dev/samples/load` returns 404 even with a fake admin override and with the emulator env var set; with `app_env="dev"` and no `FIRESTORE_EMULATOR_HOST` returns 404 `not_available`; with dev plus env var: no token 401, student 403, admin 200. Jobs use `MemoryStore` via `app.dependency_overrides` and assert morning returns `dueSoon`/`overdue`/`publishDue` keys and nightly `students`; health returns the `rules` block with `version == "2"`.
- [ ] Step 2: RED. Step 3: implement `dev.py` and the `main.py` include (`app.include_router(dev_router, prefix="/v1/dev")` inside the existing `if dev:` block). Step 4: GREEN; run `$PYTHON -m pytest -q backend/tests/test_dev_routes.py backend/tests/test_cors_and_routers.py`.
- [ ] Step 5: Commit `feat(console): emulator-only dev routes for health and scheduled jobs`.

### Task C4: Sample accounts and the shared content seed reader

**Files:**
- Create: `backend/app/samples/__init__.py`, `backend/app/samples/content.py`, `backend/tests/test_samples_content.py`
- Modify: `frontend/src/services/devAccounts.ts` (add editor `editor@college.edu` / `editor123`, uid `uid-edt-0001`, and club owner `club@college.edu` / `club123`, uid `uid-clb-0001`, `clubId: 'sample-tech-circle'`), `backend/scripts/seed_emulator.py` (claims `{role}` for admin/editor, `{role, clubId}` for club_owner; students stay `{}`), `backend/tests/test_seed_emulator.py`

**Interfaces:** Produces in `content.py`:
```python
TYPE_BY_STEM = {"clubs": "club", "topics": "topic", "posts": None, ...}
def read_seed_dir(path: Path) -> dict[str, list[dict]]        # *.json: a dict {type: rows} or a list named by TYPE_BY_STEM; files sorted; unknown type raises SeedError
def check_rows(rows_by_type: dict[str, list[dict]]) -> list[str]   # every row needs isMock True; returns problems
def load_content(service: CmsService, dirs: list[Path], *, apply: bool, actor: str = "samples") -> dict  # dry run validates only; apply imports with mode="publish"; returns per type created/updated/unchanged/rejected counts; rejected rows raise nothing but are listed
class SeedError(Exception)
```
`apply=False` never writes (assert `store.writes == 0`). Mock reads `seed/fixtures/cms-content` today and `seed/content/*/` later. The editor and club-owner accounts also let the owner see the content screens in the identity switcher.

- [ ] Step 1: Tests: `read_seed_dir` on the real `seed/fixtures/cms-content` returns club, topic, article, podcast, event, reel, roadmap, weeklyIssue; a row without `isMock` yields a problem; unknown stem raises; `load_content(..., apply=False)` with a `MemoryStore` service reports counts and zero writes; `apply=True` publishes and second run reports all unchanged; a row referencing a missing `titleId` is rejected, not crashed. `test_seed_emulator`: new accounts get the right claims (FakeAuth records) and the dev-accounts parser returns 5 accounts.
- [ ] Step 2: RED. Step 3: implement. Step 4: GREEN; also `npx jest` for any test importing `devAccounts` and G2.
- [ ] Step 5: Commit `feat(console): editor and club-owner sample accounts, shared content seed reader`.

### Task C5: Demo loans in every state and clear

**Files:**
- Create: `backend/app/samples/loans.py`, `backend/app/samples/clear.py`, `backend/tests/test_samples_loans.py`

**Interfaces:**
```python
SAMPLE = {"isSample": True, "sampleSet": "console"}
STUDENTS = ({"uid": "uid-stu-9921", "studentId": "STU-9921", "name": "Raghu"}, {"uid": "uid-stu-9922", "studentId": "STU-9922", "name": "Ananya Sharma"})
STATES = ("pending", "active", "return_pending", "returned", "overdue", "renewed")
def plan_sample_loans(books: list[dict], today: date) -> list[dict]   # pure; picks issuable on_shelf copies, one per (student, state) pair of the matrix below; deterministic; raises SeedError if fewer than 8 candidate copies
def apply_sample_loans(store: CmsStore, plan: list[dict], now: datetime) -> dict   # idempotent: counts {created, unchanged}; ids "SAMPLE-LOAN-<n>" / "SAMPLE-REQ-<n>"
def clear_samples(store: CmsStore, cms: CmsService | None, actor: str = "samples") -> dict  # {loans, requests, locks, notifications, stats, restoredBooks, content}
```
Matrix (student A = Raghu, B = Ananya): A active (due tomorrow, so the morning job sends a notice), A overdue (due 6 days ago), A renewed (`renewals: 1`), A return_pending (with its return request), B pending (borrow request plus `borrowLocks/{bookId}`), B returned (with `returnedDate`), B active. Doc shapes mirror `firestoreAdapter` (`loans`, `activeRequests`, `books.status`, `books.unavailableUntil`, `bookCustody` history, `availability/{dept}.counts` decrement and `backOn` for active, overdue, renewed and return_pending loans). Dates use `format_due` for `dueDate` and ISO for `dueAt`. All written docs carry `SAMPLE`. Clear: for every sample loan not `returned` whose book is not `on_shelf`, set the book `on_shelf`, remove `unavailableUntil`, reset custody `{uid: None, currentOwner: None}`, increment the availability count and drop `backOn[titleId]`; delete tagged loans, requests, locks, custody history entries are reset; delete `notifications` whose `loanId` is a sample loan and `userStats/{uid}` for the two sample uids; call `cms.remove_samples` when `cms` is given. Second clear returns all zeros.

- [ ] Step 1: Tests with `MemoryStore` seeded by a few synthetic books and availability: plan covers all six states and both students; apply twice gives `created == 7` then `0`; availability counts decrement by 5 (active, overdue, renewed, return_pending, B active) and books carry `borrowed`/`return_pending`; clear restores counts and statuses (also after a test mutates one sample loan to `returned` and another to `active`), deletes derived notifications, second clear is all zeros, untagged loans and untagged books survive; not enough books raises `SeedError`.
- [ ] Step 2: RED. Step 3: implement. Step 4: GREEN.
- [ ] Step 5: Commit `feat(console): demo loans in every state and tag-only clear`.

### Task C6: Loader steps, routes and script (emulator)

**Files:**
- Create: `backend/app/samples/steps.py`, `backend/scripts/load_samples.py`, `backend/tests/test_samples_steps.py`, `backend/tests/test_samples_emulator.py` (marked `emulator`)
- Modify: `backend/app/api/v1/dev.py` (add routes), `frontend/package.json` (script `seed:samples`)

**Interfaces:** `STEPS = ("accounts", "catalog", "placement", "content", "packs", "loans")`; `run_step(name: str, ctx: StepContext) -> dict` where `StepContext(store, service|None, publisher|None, auth_mod|None, now, today)`; `run_all(ctx, steps=STEPS) -> dict[str, dict]`. Steps: `accounts` = `seed_emulator.seed(auth, db, accounts, [])` (never the demo books); `catalog` = `import_catalog.main([...])` captured JSON (target emulator only); `placement` = `seed_placement.main(["--apply", "--run-id", "console-sample", "--out", <tmp>])`; `content` = `load_content(service, [fixtures/cms-content, seed/content/*], apply=True)`; `packs` = mark catalog dirty and `publish_pending` (needs the storage emulator, otherwise `{skipped: "storage_not_configured"}`); `loans` = `plan_sample_loans` from the real `books` plus `apply_sample_loans`. Routes: `POST /v1/dev/samples/step/{name}` (unknown 404 `unknown_step`), `POST /v1/dev/samples/clear`; both require admin and the dev guard. Script: `load_samples.py [--steps a,b] [--clear] [--dry-run]`; exits non-zero without `FIRESTORE_EMULATOR_HOST` (and without `FIREBASE_AUTH_EMULATOR_HOST` for `accounts`) and has no project target. `npm run seed:samples` runs it with the emulator env vars like `seed:emulator`.

- [ ] Step 1: Unit tests: script refuses without env vars (exit message names the variable, nothing imported lazily is touched); `--dry-run` prints the step list and writes nothing; unknown step name rejected; route tests (dev, emulator var, admin override) call `step/loans` and `clear` against `MemoryStore` and assert the payloads; `unknown_step` is 404.
- [ ] Step 2: Emulator test (`test_samples_emulator.py`): run all steps twice on a cleared emulator; second run reports zero new writes for catalog, content and loans; assert real catalog size (4,223 titles), placement coverage, content published and manifest has `content` and `hub`, 7 sample loans; `clear` then `clear` again (second all zeros) leaves 4,223 titles and 22,840 copies, restores availability, and a following load recreates the 7 loans.
- [ ] Step 3: RED. Step 4: implement `steps.py`, routes, script, npm script. Step 5: GREEN: `$PYTHON -m pytest -q`, then `PYTHON=$PYTHON npm run test:import:emulator` (note: emulator run uses `--only firestore`; the auth and packs steps are covered by their unit tests, and the packs step is also checked as `skipped`).
- [ ] Step 6: Commit `feat(console): sample-data loader (accounts, catalog, placement, content, packs, loans) with emulator-only routes and script`.

### Task C7: Console screen

**Files:**
- Create under `frontend/src/features/console/`: `TestConsoleScreen.tsx`, `consoleApi.ts`, `identities.ts`, `__tests__/console.test.tsx`
- Modify: `frontend/src/features/lazy.tsx` (add `LazyTestConsole`), `frontend/src/features/lazy` boundary test if it enumerates exports

**Interfaces:** `TestConsoleScreen: React.FC<{ user: UserProfile; host: ConsoleHost; onClose(): void; onOpen(target: ConsoleTarget): void }>`. `consoleApi`: `devHealth(): Promise<DevHealth>`, `loadStep(name: string): Promise<Record<string, unknown>>`, `clearSamples()`, `runJob(name: 'morning' | 'nightly' | 'publish-due')`, all through `apiFetch` with `timeoutMs: 600000`. `identities.ts`: `CONSOLE_IDENTITIES = [{key:'student', ...}, 'student2', 'admin', 'editor', 'club_owner']` built from `SEEDED_ACCOUNTS` (label, email, password). Sections in order: Build info (app env, data provider, backend URL, emulators flag, signed in as uid/role/clubId, pack versions from the manifest via `firestoreManifestSource`), Identity (button per identity: sign out then `AuthService.signInWithEmail`; the current one is marked), Sample data and jobs (admin only; a student sees "Sign in as admin to load data"): "Load sample data" runs `STEPS` one by one and prints one result line per step, "Clear sample data" asks for one confirm tap, three job buttons print the JSON result summary; Features (one row per `ALL_FEATURES` with status badge, phase, howToTry, and an Open button that is disabled with a hint when `row.host` differs from `host` or there is no target); Health (button "Run checks": API ping via `devHealth`, auth emulator, Firestore, rules version, packs manifest loads, each as ok/fail text).

- [ ] Step 1: Tests (mock `consoleApi`, `AuthService`, manifest source): renders one row per registry entry (count equals `ALL_FEATURES.length`); Open on a host-matching row calls `onOpen(target)`; Open on a not-built row and on a wrong-host row is disabled and does not call; identity buttons call `signInWithEmail` with the right email and password after `signOut`; Load runs the six steps in order and shows each result, stops and shows the error on the first failure; Clear requires the second tap; student host hides the data and job buttons; Health shows both a passing and a failing probe.
- [ ] Step 2: RED. Step 3: implement. Step 4: GREEN, G2, `npx jest src/features`.
- [ ] Step 5: Commit `feat(console): test console screen (identities, sample data, jobs, feature list, health)`.

### Task C8: Entry points (student map button, admin profile row) and host wiring

**Files:**
- Modify: `frontend/src/screens/StudentMapScreen.tsx`, `frontend/src/screens/admin/AdminProfileTab.tsx`, `frontend/src/screens/admin/AdminShell.tsx`, `frontend/src/features/explore/ExploreStack.tsx` (optional `initialRoute?: {name: string; params?: Record<string, any>}` prop, default unchanged), `frontend/src/features/__tests__/lazyBoundaries.test.tsx`, `frontend/src/screens/admin/__tests__/adminCatalog.snapshot.test.tsx` and its snapshot only if the test renders the profile tab with the flag on
- Create: `frontend/src/features/console/__tests__/entryPoints.test.tsx`

**Interfaces:** `AdminProfileTab` gains `onOpenConsole?: () => void` (row "Test console" after "Content & settings", same classes as its siblings). `StudentMapScreen` renders `<Pressable testID="open-console">` labelled "Try features" (under the Explore button, same classes) only when `APP_CONFIG.TEST_CONSOLE`. Both hosts mount `LazyTestConsole` as a full-screen overlay inside `<Suspense>` and map targets: student host `explore*` to opening `LazyExploreStack` with `initialRoute` (`explore` home, `explore:search` search, `explore:title` title with params `{id: 'T1326'}`, `explore:dashboard`, any `explore:<key>` the same way), `notices` to the Notices overlay, `collections` to the Collections tab; admin host `admin:cms` to `setCmsOpen(true)`, `admin:shelf-tools` to the shelf tools modal, `admin:labels` to the labels flow. The console closes itself when a target opens.

- [ ] Step 1: Tests with `jest.mock('../../../config/env')` toggling `TEST_CONSOLE`: flag off, `StudentMapScreen` has no `open-console` and `AdminProfileTab` without `onOpenConsole` has no "Test console" text; source guards: `StudentMapScreen` and `AdminShell` import the console only via `LazyTestConsole` and `AdminShell` passes `onOpenConsole` only inside a `TEST_CONSOLE` condition (same pattern as `lazyBoundaries.test.tsx`); flag on: the button and row render and pressing them mounts the console mock; pressing Open for `notices` opens Notices. Add `LazyTestConsole` to the lazy-export check.
- [ ] Step 2: RED. Step 3: implement (small additive edits). Step 4: GREEN: `npx jest` (all 9 snapshots unchanged unless an additive row is explained), G2.
- [ ] Step 5: Web export size check (`npx expo export --platform web` into the scratchpad): entry chunk delta and new lazy chunk size recorded in the ledger (NOT RUN if the export fails).
- [ ] Step 6: Commit `feat(console): entry points (student map button, admin profile row) visible only in dev builds`.

---

## Phase S: Shared scaffold for parallel work

### Task S1: Explore lane rows, routes and placeholder screens, console rows

**Files:**
- Create: `frontend/src/features/explore/lanes/{index.ts,v6.ts,v7.ts,v8.ts,v9.ts}`, `frontend/src/features/explore/ComingIn.tsx`, `frontend/src/features/explore/__tests__/lanes.test.tsx`
- Modify: `frontend/src/features/explore/ExploreHome.tsx` (render lane rows after Search and My dashboard), `ExploreStack.tsx` (merge `LANE_ROUTES`), `frontend/src/features/console/registry/{v6,v7,v8,v9}.ts` (give each row `target: 'explore:<key>'`, `host: 'student'`, status stays `not built`, `howToTry` "Opens a placeholder that says Coming in phase X")

**Interfaces:**
```ts
export interface LaneRow { key: string; title: string; subtitle: string; testID: string }
export interface LaneRoute { title: string; screen: React.ComponentType<any> }   // lazy-wrapped
export interface Lane { rows: LaneRow[]; routes: Record<string, LaneRoute> }
// lanes/vN.ts: export const LANE: Lane   (the lane owns this file completely)
// lanes/index.ts: export const LANES: Lane[]; export const LANE_ROWS; export const LANE_ROUTES   (never edited again)
// ComingIn.tsx: export const ComingIn: React.FC<{ phase: string; name: string }>  // text "Coming in phase V7"
```
Keys and placeholders: V6 `clubs` ("Clubs", phase V6) and `techweekly` ("Tech Weekly", V6); V7 `reels` ("Reels", V7); V8 `roadmaps` ("Roadmaps", V8) and `requests` ("My requests", V8); V9 `assistant` ("Ask the librarian", V9). Each placeholder screen is `React.lazy(() => import('../ComingIn'))` wrapped with the phase and name. Row order on ExploreHome: Reels, Roadmaps, Clubs, Tech Weekly, My requests, Ask the librarian. The old footer text "Reels, roadmaps, clubs and Tech Weekly will appear here." is removed because the rows now exist.

- [ ] Step 1: Tests: ExploreHome renders the six rows in order with testIDs `open-reels`, `open-roadmaps`, `open-clubs`, `open-techweekly`, `open-requests`, `open-assistant`; pressing one pushes its key and the stack shows "Coming in phase V7" (and V6, V8, V9 for the others); existing `explore.test.tsx` still passes; a drift test: every key of `LANE_ROUTES` plus the base keys (`home`, `search`, `title`, `dashboard`) has a registry row whose `target` is `explore:<key>` (base keys: search, title, dashboard by their rows; `home` exempt); a source guard that `ExploreHome.tsx` and `ExploreStack.tsx` do not import any `lanes/vN` file directly.
- [ ] Step 2: RED. Step 3: implement. Step 4: GREEN; `npx jest src/features`, G2, full `npx jest`.
- [ ] Step 5: Commit `feat(scaffold): explore lane rows, placeholder routes and console rows for V6 to V9`.

### Task S2: Search-kind plug-in registries and lane stubs with marked sections

**Files:**
- Create: `frontend/src/services/search/kinds.ts`, `frontend/src/services/search/kinds/{index.ts,v6.ts,v7.ts,v8.ts,v9.ts}`, `frontend/src/services/search/__tests__/kinds.test.ts`, `backend/app/packs/search_kinds.py`, `backend/app/packs/kinds/{__init__.py,v6.py,v7.py,v8.py}`, `backend/app/api/v1/lanes/{__init__.py,v6.py,v7.py,v8.py,v9.py}`, `backend/tests/test_search_kinds.py`, `backend/tests/test_lane_contract.py`
- Modify: `backend/app/api/v1/__init__.py` (include `lanes_router` once), `backend/app/api/internal/__init__.py` and `firestore.rules.tmpl` (marker comments only: `# --- V6 begin ---` / `# --- V6 end ---` and V7, V8, V9 blocks, placed after the last existing route or before the closing of the documents block, and never around the catch-all)

**Interfaces (the documented contract):**
```ts
// kinds.ts
export interface SearchDoc { kind: string; id: string; title: string; text: string; topics: string[]; titleId?: string; parent?: string }
export interface SearchKind { kind: string; label: string; order: number; open(doc: SearchDoc): { route: string; params?: Record<string, unknown> } }
export function registerSearchKind(k: SearchKind): void   // duplicate kind throws
export function getSearchKinds(): SearchKind[]            // sorted by order then kind
export function resetSearchKinds(): void                  // tests only
export function groupByKind(docs: SearchDoc[]): { kind: SearchKind; docs: SearchDoc[] }[]  // unknown kinds dropped
// kinds/vN.ts: export const KINDS_VN: SearchKind[] = []   // lane owns the file; index.ts registers all lane arrays once
```
```python
# search_kinds.py
@dataclass(frozen=True)
class SearchKindDef: kind: str; label: str; order: int; build: Callable[[PackSource], Iterable[dict]]
class PackSource(Protocol): def pack(self, name: str) -> list[dict] | None
def register_kind(k: SearchKindDef) -> None   # duplicate raises
def all_kinds() -> list[SearchKindDef]        # sorted by order then kind; imports app.packs.kinds.v6..v8 once, ModuleNotFoundError of exactly that module ignored
def validate_doc(kind: str, doc: dict) -> list[str]  # required keys, types, id unique-per-kind checked in build_search_docs, text <= 4000 chars, topics list of str
def build_search_docs(source: PackSource) -> list[dict]   # runs every kind, stamps kind, drops and reports invalid docs via a returned (docs, problems) tuple
```
The Python signature is `build_search_docs(source) -> tuple[list[dict], list[str]]`. Lane stubs in `app/packs/kinds/vN.py` export `KINDS: list[SearchKindDef] = []`; `app/api/v1/lanes/vN.py` exports `router = APIRouter()` and `lanes/__init__.py` includes the four routers (no prefix; lanes declare their own paths). `test_lane_contract.py` asserts the marker pairs exist exactly once per lane in `internal/__init__.py` and `firestore.rules.tmpl`, that the generated rules still build (`node ../scripts/build-rules.cjs --domain college.edu --out <tmp>`), and that no `lanes/vN` file imports another lane's module.

- [ ] Step 1: Tests with a dummy kind `dummy` (label "Dummy", order 99, builder yielding two docs): TS and Python register, list sorted, duplicate throws, `groupByKind` drops unknown kinds, `open` returns the route; Python builder output stamped with `kind`, invalid doc (missing `title`, text over 4000 chars, non-list topics) reported and dropped, two docs with the same id in one kind reported, a builder that raises is isolated (problem reported, other kinds still built); `resetSearchKinds` isolates tests.
- [ ] Step 2: RED. Step 3: implement registries, stubs, router aggregation, marker comments. Step 4: GREEN: `$PYTHON -m pytest -q`, `npx jest src/services/search`, G2, G3 (rules still pass with markers), G4.
- [ ] Step 5: Commit `feat(scaffold): search-kind registries, lane stubs and marked sections`.

### Task S3: Seed content folder, `seed_content.py` and the lane contract doc

**Files:**
- Create: `seed/content/README.md`, `seed/content/{v6,v7,v8}/.gitkeep`, `backend/scripts/seed_content.py`, `backend/tests/test_seed_content_script.py`
- Modify: `docs/handoff/HANDOFF.md` (new section "Parallel lane contract" after section 7)

**Interfaces:** `seed_content.py [--dry-run | --apply] [--target emulator|project] [--project P --confirm-project P] [--publish] [--dirs seed/content]`. Dry run is the default and also the behaviour when no flag is given; it needs no emulator, reads titles from `data/titles.csv` (`Title_ID` column), validates every row with the CMS validators (client-independent Python specs) and prints counts; any problem exits 1 (non-existent `titleId`, row without `isMock: true`, invalid fields). `--apply` requires the guard from `import_catalog.guard_target`, builds a `CmsService` on `FirestoreStore` and calls `load_content(service, dirs, apply=True)` (the same `import_items` path as the admin import); without `--publish` rows import as drafts. Seed file format in the README: `seed/content/<lane>/<type>.json` is a JSON list of rows of that content type (`club`, `article`, `podcast`, `event`, `reel`, `roadmap`, `weeklyIssue`, `topic`, `titleContent`), every row `isMock: true`, `titleId` values from the real catalog.

The "Parallel lane contract" section states: the six per-lane files above and who owns them; shared files and their marked sections; append-only rule for `firestore.indexes.json` and `package.json`; lanes push only their own branch and merge-back order C > E > D > F1; per-lane emulator ports; every lane flips its console registry rows and adds its own seed files; search kinds register through their own `kinds/vN` files; how to add a placeholder replacement (replace `LANE` in `lanes/vN.ts`).

- [ ] Step 1: Tests: dry run on the repo's `seed/content` (empty) passes with zero rows; a temp dir with a good file passes; a bad `titleId`, a missing `isMock`, an unknown type and invalid JSON each exit 1 with a message naming the file; the default (no flags) never writes; `--apply` without `FIRESTORE_EMULATOR_HOST` exits non-zero; `--apply` with a `MemoryStore` service seam writes drafts, and `--publish` publishes.
- [ ] Step 2: RED. Step 3: implement script, folder, README, HANDOFF section. Step 4: GREEN: `$PYTHON -m pytest -q`.
- [ ] Step 5: Commit `feat(scaffold): seed/content folder, seed_content.py and the parallel lane contract`.

---

## Final task

### Task F1: Final gates, docs and status

**Files:** Modify `docs/handoff/HANDOFF.md` (status table: add rows "Test console" and "Scaffold", section 5 how to try everything with exact commands, section 4 tree entries); Create `docs/handoff/plans/CONSOLE.md` (copy of this plan), `docs/handoff/ledgers/CONSOLE.md` (copy of the ledger).

- [ ] Step 1: Run G1 to G7 for real on the final tree; record numbers. If a gate fails twice, stop and report.
- [ ] Step 2: Web export entry chunk and console chunk sizes; snapshot diff report.
- [ ] Step 3: Start the real stack once if possible (emulators, API with `APP_ENV=dev`, `load_samples.py`) and record the result, else NOT RUN.
- [ ] Step 4: Write the docs, copy plan and ledger, commit `docs: console plan, ledger and handoff status`, push.
