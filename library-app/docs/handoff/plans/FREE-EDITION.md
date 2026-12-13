# Free-tier Edition Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use executing-plans. Steps use checkbox syntax.

**Goal:** Library Navigator runs on the Firebase Spark plan (no billing, no paid models); everything paid is parked behind one `EDITION` flag (default `free`), kept, and listed in `FUTURE.md`.

**Architecture:** One `EDITION` flag read by app, backend, rules builder and Firebase config. Free replacements: packs as Firestore bytes docs, admin tool on the owner's computer (`admin_local.py`), client transactions for renew and requests, on-device notices, stats and assistant. Parked code stays in place and is declared in `edition-manifest.json`.

**Tech Stack:** Expo/React Native + NativeWind, Firebase (Firestore, Auth, Hosting), FastAPI + Admin SDK, Jest, pytest, Firestore emulator, fflate.

**Spec:** the architect's design (scratchpad `design-free-edition.md`, tasks F1-F26, assumptions A1-A11, Spark deploy checklist). It is a session scratch file, so its task table is mirrored here; `ledgers/FREE-EDITION.md` records what was done per task.

## Global Constraints
- Branch `sanjay-code/bold-hypatia-gvqf84`; one commit per task, pushed after each; only `git add` named files; touch only `library-app/`; never force-push or rebase.
- Emulator/mock data only; scripts refuse non-emulator targets. No secrets, `.env`, node_modules or generated rules files committed.
- `free` is the default edition everywhere; existing look unchanged (9 admin snapshots unchanged); new UI plain NativeWind.
- Read-budget gate stays green (cold at most 10, warm 5). Nothing parked is deleted.
- Run every gate for real; record NOT RUN honestly.

## Review Focus
- Unknown `EDITION` value falls back to free (app) or errors (backend/rules), never to full.
- A free build must make no request to a billable host (Jest recorder, backend network-off test, audit script).
- Free rules must deny renew on overdue, second renew, wrong days, locked copy, other student.
- Loader must stop at the daily write cap and resume with zero duplicate writes.
- Assistant port must keep honesty rows at 100 percent.

## Tasks (design order; each: failing test first, gate, ledger line, commit, push)
| # | Task | Gate |
|---|---|---|
| F1 | `edition-manifest.json`, `FUTURE.md`, `scripts/free-edition-audit.cjs --manifest-only` | manifest/FUTURE parity test |
| F2 | `config/edition.ts`, app.config guard, eas/.env defaults, `describeEdition`, `test:full` | jest both, tsc |
| F3 | `backend/app/edition.py`, settings validation, conftest markers, router gating | pytest both editions |
| F4 | build-rules edition blocks, `firebase.json` free + `firebase.full.json`, `test:rules:full` | rules tests both |
| F5 | `FirestorePackStorage` + publisher wiring | pytest |
| F6 | Client `fs://` pack source + fflate, rules for packs | jest, emulator read budget |
| F7 | Ambient loops as `ambientClips/*` | pytest, jest, rules |
| F8 | `admin_local.py` | pytest |
| F9 | `apiClient` free guard, `EXPO_PUBLIC_ADMIN_LOCAL`, CMS draft-only | jest |
| F10 | `updatedAt`/`dueAtTs` on lending writes, loans index, `myLoans.ts` | emulator |
| F11 | Renewal port, client tx, free rules | jest parity, rules, emulator |
| F12 | Notices + stats ports, screens, hide leaderboard/prefs | jest |
| F13 | Requests tx, voter ledger, rules, admin client path | rules, emulator, jest |
| F14 | Custom stage on device, private doc shapes | jest, rules |
| F15 | recompute_step in publish-pending, hide parked settings/UI | pytest, jest |
| F16 | `assistant` pack builder, size gate | pytest |
| F17 | TS assistant port part 1 | jest parity |
| F18 | TS assistant port part 2, client free path | golden parity |
| F19 | `first_load.py` throttled loader | emulator count test |
| F20 | `set_role.py` | pytest |
| F21 | Console free mapping, parked rows | jest, import emulator |
| F22 | No-billable-call tests | jest, pytest |
| F23 | Audit script full checks, CI job | audit + fixture tests |
| F24 | CI matrix | workflow lint |
| F25 | Docs: FUTURE.md final, infra Spark section, HANDOFF | audit |
| F26 | Final gates both editions, sizes | all |

If a task cannot meet its gate as written, the ledger records the deviation and the reason; no gate is faked.
