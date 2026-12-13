# Library Navigator: features and what each one uses

## The stack

| Layer | Used |
|---|---|
| App | Expo 58, React Native 0.88, React 19, TypeScript; Android, iOS and web from one codebase |
| Styling | NativeWind 4 (Tailwind CSS 3) |
| Database and login | Firebase Auth (email/password, college domain) and Cloud Firestore |
| Backend | Python 3.12, FastAPI, Pydantic, firebase-admin |
| Tests | Jest, Testing Library, Firebase emulators, pytest |

`App.tsx` picks the screen by role: `student` gets the map, `admin` gets the catalog screen, `editor` and `club_owner` get the content screens.

### Editions

`free` (default) runs on the Firebase Spark plan with no billing account. `full` switches the paid parts back on (see `FUTURE.md`). The switch is `EXPO_PUBLIC_EDITION` (app) and `EDITION` (backend and rules builder). In the free edition the API runs on the owner's computer through `backend/admin_local.py`, for admin tasks only.

### How students get data

Published content is packed into compressed, versioned "packs" (`backend/app/packs/`). The app reads `meta/manifest`, downloads only changed packs (`services/packs/`, `fflate`, SHA-256 check) and caches them with AsyncStorage. This keeps Firestore reads low.

Paths below are under `frontend/src/` unless they start with `backend/` or another top folder.

## Accounts

| Feature | What it does | Used inside |
|---|---|---|
| Sign in and roles | College email, verified before use; roles come from Auth custom claims | `screens/AuthScreen.tsx`, `services/authService.ts`, `services/authPolicy.ts`, Firebase Auth, `backend/app/auth.py`, `backend/app/roles.py`, `backend/scripts/set_role.py` |
| Access control | Who can read and write each collection | `firestore.rules.tmpl`, built by `scripts/build-rules.cjs` |

## Finding books

| Feature | What it does | Used inside |
|---|---|---|
| 3D campus and library map | Walk the campus and library, open shelves | `screens/StudentMapScreen.tsx`, `components/map3d/`, three.js r128 (loaded from cdnjs), `react-native-webview` |
| Explore and search (partial) | Search titles, topics and content on the device | `features/explore/`, `services/search/`, `minisearch`, `services/catalogRepository.ts` |
| Title info (partial) | Summary, topics, chapters, copies, availability | `features/explore/TitleInfoScreen.tsx`, `services/contentRepository.ts`, `services/availabilityRepository.ts` |

## Borrowing

| Feature | What it does | Used inside |
|---|---|---|
| QR scan and checkout | Scan a copy label to request it | `screens/QRScannerScreen.*`; phones use `expo-camera`, web uses the browser camera (`getUserMedia`) with manual entry; `services/lendingService.ts` |
| QR generation and labels | Printable labels, at most 480 per sheet | `services/qrEngine.ts` (own ISO 18004 encoder), `services/labels/`, `components/QRCodeModal.tsx` |
| Loans and renewals | One renewal, refused if overdue or someone else is waiting | `screens/CollectionsScreen.tsx`, `services/loanRenewal.ts`; full edition also `backend/app/api/v1/loans.py` |
| Notices (in app) | Due-soon and overdue messages | `features/notifications/`, `services/notificationRepository.ts`, `backend/app/ops/` |
| Read later and reviews | Save books, post reviews | `services/readLaterService.ts`, `services/reviewRepository.ts`, `components/BookReviewModal.tsx` |
| Dashboard (partial) | Your reading stats | `features/dashboard/`, `services/statsRepository.ts` |

## Library staff

| Feature | What it does | Used inside |
|---|---|---|
| Catalog and requests | Manage books and borrow requests | `screens/AdminCatalogScreen.tsx`, `screens/admin/`, `hooks/useAdminCatalog.ts` |
| Shelf tools and audit | Suggests shelf, bay and row with a reason; audits a shelf; learns usual places | `features/admin/shelf/`, `services/shelf/`, `backend/app/shelf/`, `seed/shelf-config.json` |
| Content and settings (CMS) | Clubs, articles, events, reels, roadmaps, Tech Weekly, settings; publish and roll back | `features/admin/cms/`, `cms/`, `services/cms/`, `backend/app/cms/`, `backend/app/api/v1/admin_content.py`, `admin_packs.py` |
| Catalog import | Loads the Excel register (4,223 titles, 22,840 copies) | `backend/app/catalog/`, `openpyxl`, `backend/scripts/import_catalog.py`, `first_load.py` |

## Student life and learning

| Feature | What it does | Used inside |
|---|---|---|
| Clubs, club pages, articles, podcasts, events | Published club content; podcasts link to outside players | `features/hub/`, `services/hubRepository.ts`, `backend/app/packs/hub.py` |
| Tech Weekly | Weekly issue of reads and repositories, with an editor | `features/weekly/`, `services/weeklyRepository.ts`, `backend/app/jobs/tech_weekly.py` |
| Reels | Short study cards with optional ambient sound, a daily limit and quiet hours | `features/reels/`, `services/reels/`, `expo-audio` |
| Reels in the CMS (partial) | Edit, preview and publish cards; "Generate from book" is written but not mounted | `services/reels/generate.ts`, `features/reels/GenerateFromBook.tsx` |
| Roadmaps | Staged reading paths with live availability and your own stages | `features/roadmaps/`, `services/roadmapRepository.ts`, `backend/app/roadmaps/` |
| Book requests | Request and vote for books | `features/requests/`, `services/requestRepository.ts`, `requestsFree.ts` |
| Assistant | Answers from library data only; no paid AI service | `features/assistant/` (on-device intent classifier and BM25 retrieval); `backend/app/assistant/` with an optional fine-tuned MiniLM (ONNX) in the full edition |
| Test console (development) | Lists every feature and how to try it | `features/console/` |

## Parked in the free edition

Built, but they need a paid plan.

| Feature | Used inside |
|---|---|
| Push reminders | `expo-notifications`, `services/pushRuntime.ts`, Cloud Scheduler |
| Email reminders | Brevo, `backend/app/ops/notify.py` |
| Monthly leaderboard | Nightly job, `backend/app/ops/stats.py` |
| Tech Weekly candidate drafts | Weekly job, `backend/app/jobs/news_sources.py` |
| Search-miss insights | Cloud Run API, `backend/app/roadmaps/insights.py` |

Not built yet: reviews moderation (helpful votes, hide or unhide a review).

## Folders

| Folder | Holds |
|---|---|
| `frontend/` | The app |
| `backend/` | API, scripts and tests |
| `functions/` | Optional sign-up blocking function |
| `seed/` | Sample content, shelf setup, topic list |
| `infra/` | Deployment steps and a proposed CI file |
| `../books/`, `../data/` | Book summaries and catalog data |
