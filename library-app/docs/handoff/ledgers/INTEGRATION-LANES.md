# Integration ledger: V6 + V8 + V7 + V9 lanes (claude/integration-lanes) and the review fixes (claude/integration-fixes)

Base cb4f147. Merge order V6, V8, V7, V9. Merged HEAD 9829578 (6b1e2b4 adds the V9 measured-model docs). Fixes are on `claude/integration-fixes` (based on 6b1e2b4).

## Merge conflicts and resolutions
| Merge | Conflicted files | Resolution |
|---|---|---|
| V6 (7360738) | none | clean |
| V8 (28752d4) | `backend/tests/test_search_kinds.py`, `frontend/.../AdminCmsHome.tsx`, `console/__tests__/registry.test.ts`, `explore/__tests__/lanes.test.tsx`, `services/search/__tests__/kinds.test.ts`, `infra/README.md` | Both sides kept: each lane's placeholder case removed from the shared tests, V6 and V8 sections both kept in `AdminCmsHome.tsx` and `infra/README.md` |
| V7 (541a1a7) | `test_search_kinds.py`, `HANDOFF.md`, `registry.test.ts`, `lanes.test.tsx`, `kinds.test.ts`, `infra/README.md` | Same pattern: union of lane edits; status rows and README sections kept side by side |
| V9 (9829578) | `HANDOFF.md`, `registry.test.ts`, `lanes.test.tsx`, `infra/README.md` | Same pattern |

All conflicts were in the files the lane contract (HANDOFF 7a) predicts: shared tests that asserted "no lane built yet", HANDOFF and infra docs, and one marked section in `AdminCmsHome.tsx`.

## Independent review (of 9829578) and what happened
Fixed on `claude/integration-fixes`:
- **H1** sample loader dropped lane content (`bad_ref`: 3 of 6 articles, 1 podcast, all 3 roadmaps, the weekly issue, 8 of 11 reels). New `topics` step (364-topic vocabulary, same source as `seed_content.py`) runs before `content`. In-memory test and the emulator test assert zero rejections for every content type; `test:import:emulator` 10 passed.
- **H2** `bookRequests` client create is now `allow create: if false;` (API-only). The rules test is now a deny test. The client already used `POST /v1/requests`; nothing else wrote the collection. The dead `userRoadmaps` rule is closed (`allow read, write: if false`), nothing in code used it; its test is now a deny test.
- **M1** `ExtLink` opens only http(s) and shows other schemes as plain text; `hub_rows` drops non-https club links and blanks non-https `audioUrl` / `linkUrl`. Tests on both sides (frontend tests fail without the fix).
- **M3 (wording only)** availability answers say "N copies in the catalog, M of them issuable. This is the catalog count, not live; check live availability on the book page." Test asserts the old "lendable" / "right now" claims are gone.
- **M4** `openPath.emulator.test.ts` reads `PACK_PYTHON` or `PYTHON` and fails with a clear message when unset (it used to skip silently on a hard-coded path from another session). `realPack.test.ts` does the same lookup, skips locally with a warning, and fails when `CI` is set. CI frontend job now sets up Python, installs backend requirements and runs `test:emulator` and `test:import:emulator`. Never run on GitHub yet.
- **M6** HANDOFF status rows V6 to V9, assistant bullet (key-free, no Haiku/Opus), assistant budget line, ledger list; infra README weekly job, nightly text and v0-standins line; design 04 example text.

Remain (need owner decisions or are larger):
- **M2** requester linkage: `bookRequests.requestedBy` is a uid readable by every student, and leaderboard entries publish `uid` (`ops/service.py:105`). Fix idea: server-only requester doc or salted hash, serve "my requests" from the API, drop `uid` from leaderboard entries.
- **M3 (rest)** author-token-only match satisfies `locate`/`availability` ("where is Harry Potter" answers with an author-name match, conf 0.925); `not_held` is shown alongside titles ("OS book irukka?"); Tamil-English coverage is partial ("datastructers book venum" gives not_held); the client never overlays live availability counts; `Thresholds()` is hard-coded, not read from `config/app.assistant`.
- **M5** about 140 MB image growth (onnxruntime 74 MB, tokenizers 12 MB, numpy 57 MB) for a model with no published weights; `neural.py` imports numpy at module level. Fix idea: `requirements-neural.txt` plus lazy import.
- **Low** L1 private docs unconstrained by rules (client-enforced caps only); L3 `GenerateFromBook` unmounted and lane search kinds (`registerLaneKinds`, `build_search_docs`) have no callers; L4 assistant rate limit in memory per instance, `AskBody.q` has no `max_length`; L5 guard trusts quote parts labelled "From a " without checking the doc exists; L6 `_get` reads unbounded bodies and RSS uses `xml.etree` (use `defusedxml`), editors can trigger unlimited live fetches; L7 `create_request` runs the library check and dedupe before the rate limit; L8 contract deviations (V6 edited `AdminCmsHome.tsx` without begin/end markers, V8 deletes the nightly route at import time); L9 `seed_content.py --apply --publish` checks only `FIRESTORE_EMULATOR_HOST` (also require the storage emulator variable); L10 Jest 5 s timeouts under load (consider `testTimeout: 15000` in CI); L11 `<script>` queries spell-correct to author names, `request_book` intent fires on most imperatives.

## Gates on claude/integration-fixes (real runs, each alone)
| Gate | Result |
|---|---|
| `npx tsc --noEmit` | exit 0 |
| `npm test` | 97 suites passed, 1 skipped (realPack, no `PACK_PYTHON`; passes alone with it); 753 passed, 1 skipped; 9/9 snapshots |
| backend `pytest -q` | 609 passed, 11 skipped (10 emulator-marked, 1 other) |
| `npm run test:rules` | 2 suites, 135 passed |
| `npm run test:rules:storage` | 1 suite, 11 passed |
| `npm run test:emulator` (PACK_PYTHON set) | 11 suites, 82 passed, 0 skipped (openPath ran) |
| `npm run test:import:emulator` (PYTHON set) | 10 passed (was 1 failed) |
| Not run | web bundle size, real browser/device load, CI on GitHub, fine-tuned model path (no weights) |
