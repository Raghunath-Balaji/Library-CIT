# Future (parked) features

Library Navigator runs as the **free edition** on the Firebase Spark plan: no billing account, no paid models.
Everything that needs pricing or a paid model is kept in the repo, dormant behind the `EDITION` flag
(`EXPO_PUBLIC_EDITION` for the app, `EDITION` for the backend and rules builder; the default is `free`).
Each entry below is generated from `edition-manifest.json` (`node scripts/free-edition-audit.cjs --write-future`).

Honest note: with a Blaze billing account and a budget alert, everything except the LLM and store fees is projected at about
1 to 6 USD per month (projection 4.2, GCP subtotal). Blaze has no hard spending cap.

<!-- manifest:begin -->

## `cloud-run-api`

**Cloud Run API (student and admin routes)** (parked, cost class BLAZE)

Why parked: Cloud Run needs Blaze. In the free edition the same FastAPI code runs on the owner's computer as admin local (admin and dev routes only).

Cost: About 0.1 to 2 USD per month; needs a billing account (Blaze).

Files:
- backend/Dockerfile
- backend/main.py
- backend/app/api/v1/loans.py

Switch on:
1. Link a billing account and set a budget alert.
2. Deploy backend/Dockerfile to Cloud Run with EDITION=full and the env vars in infra/README.md.
3. Set EXPO_PUBLIC_EDITION=full and EXPO_PUBLIC_BACKEND_URL for the app build.

Tests that cover it today:
- backend/tests/test_cors_and_routers.py

## `cloud-scheduler`

**Cloud Scheduler jobs (morning, nightly, weekly)** (parked, cost class BLAZE)

Why parked: Scheduler needs Blaze. Reminders and stats move to the device; publish-due runs from admin local.

Cost: Free under Blaze (3 jobs); needs a billing account.

Files:
- backend/app/api/internal/__init__.py
- backend/app/ops/service.py

Switch on:
1. Create library-morning, library-nightly, library-weekly in Cloud Scheduler pointing at /internal/jobs/*.
2. Run with EDITION=full so the internal router is mounted.

Tests that cover it today:
- backend/tests/test_jobs.py
- backend/tests/test_ops.py

## `server-reminders`

**Server due and overdue reminders (notifications docs)** (replaced by a free path; the paid path is dormant, cost class BLAZE)

Why parked: Free edition computes notices on the device from the student's own loans.

Cost: Part of the scheduler cost.

Files:
- backend/app/ops/core.py
- backend/app/ops/service.py
- frontend/src/services/notificationRepository.ts

Switch on:
1. Enable the morning scheduler job (cloud-scheduler).
2. Set EXPO_PUBLIC_EDITION=full so the Notices screen reads notifications docs.

Tests that cover it today:
- backend/tests/test_ops.py

## `expo-push`

**Expo push notifications** (parked, cost class 3P$)

Why parked: Needs an EAS account and the sender server (Blaze).

Cost: Expo push is free, but needs an EAS project and a server that sends.

Files:
- frontend/src/services/pushService.ts
- frontend/src/services/pushRuntime.ts
- backend/app/ops/notify.py

Switch on:
1. Run eas init and set up FCM.
2. Deploy the API and scheduler (full edition).
3. Build the app with EXPO_PUBLIC_EDITION=full.

Tests that cover it today:
- backend/tests/test_ops.py

## `brevo-email`

**Brevo email reminders** (parked, cost class 3P$)

Why parked: Third-party account and the sender server.

Cost: Free 300 per day, then paid; 0 to 25 USD per month at 5,000 students.

Files:
- backend/app/ops/notify.py

Switch on:
1. Create a Brevo account and key (Secret Manager).
2. Set BREVO_API_KEY with EDITION=full.

Tests that cover it today:
- backend/tests/test_ops.py

## `user-stats-leaderboard`

**Nightly userStats and monthly leaderboard** (parked, cost class BLAZE)

Why parked: Needs cross-student aggregation by a server job. Dashboard XP, level, streak and badges are computed on the device in free.

Cost: Part of the scheduler cost.

Files:
- backend/app/ops/stats.py
- frontend/src/services/statsRepository.ts

Switch on:
1. Enable the nightly scheduler job.
2. Set EXPO_PUBLIC_EDITION=full to show the leaderboard row.

Tests that cover it today:
- backend/tests/test_stats.py

## `firebase-storage`

**Firebase Storage (packs, ambient, images, exports)** (replaced by a free path; the paid path is dormant, cost class BLAZE)

Why parked: Free edition keeps packs and ambient loops in Firestore bytes documents.

Cost: Needs Blaze on new projects. Egress 0.1 to 2.9 USD per month in asia-south1, 0 in a US bucket.

Files:
- backend/app/packs/storage.py
- storage.rules.tmpl
- backend/scripts/seed_ambient.py

Switch on:
1. Link billing and create the default bucket.
2. Deploy with firebase deploy --config firebase.full.json.
3. Set EDITION=full and PACKS_BUCKET.

Tests that cover it today:
- backend/tests/test_publisher.py

## `blocking-function`

**beforeUserCreated blocking function** (parked, cost class BLAZE)

Why parked: Firestore rules already require a verified college email.

Cost: Identity Platform upgrade; needs Blaze.

Files:
- functions/main.py
- functions/domain.py

Switch on:
1. Upgrade to Identity Platform and deploy functions/ with firebase.full.json.

Tests that cover it today:
- backend/tests/test_functions_domain.py

## `server-assistant-api`

**Server assistant API (POST /v1/assistant/ask)** (replaced by a free path; the paid path is dormant, cost class BLAZE)

Why parked: Free edition runs the baseline assistant on the device.

Cost: Cloud Run 512 MB when the neural model is used.

Files:
- backend/app/api/v1/lanes/v9.py
- backend/app/assistant/service.py
- frontend/src/services/assistantClient.ts

Switch on:
1. Deploy the API in full edition; the app calls it when EXPO_PUBLIC_EDITION=full.

Tests that cover it today:
- backend/tests/test_v9_api.py

## `assistant-neural-model`

**Fine-tuned MiniLM assistant model (ONNX)** (parked, cost class BLAZE)

Why parked: Serving needs the API and storage; weights were never trained here.

Cost: About 27 MB of model files in a private bucket plus Cloud Run memory.

Files:
- backend/app/assistant/neural.py
- backend/scripts/assistant
- backend/requirements-model.txt
- backend/requirements-train.txt

Switch on:
1. Build with backend/scripts/assistant/build_model.sh, publish per infra/README.md, set ASSISTANT_MODEL_DIR (full edition only).

Tests that cover it today:
- backend/tests/test_v9_neural.py

## `paid-llm-settings`

**Paid LLM model settings and budgets** (parked, cost class MODEL$)

Why parked: Settings only (modelCheap, modelDeep, opusPerUserPerDay, assistantMonthlyBudgetUsd); no adapter exists. Hidden in free.

Cost: 3 to 53 USD per month at the projection's rates; needs an owner budget decision.

Files:
- backend/app/cms/specs.py
- frontend/src/cms/specs/settings.ts
- frontend/src/cms/settingsMap.ts

Switch on:
1. Decide a budget, build a ModelPort adapter, switch to EDITION=full.

Tests that cover it today:
- backend/tests/test_cms_spec_shape.py

## `tech-weekly-draft`

**Tech Weekly draft job, live sources and note writer** (parked, cost class BLAZE)

Why parked: Needs the weekly scheduler job and network sources. The admin pastes items in free.

Cost: Scheduler plus network; the note writer model is a paid hook.

Files:
- backend/app/jobs/tech_weekly.py
- backend/app/jobs/news_sources.py

Switch on:
1. Enable library-weekly and EDITION=full; bind a model for the note writer.

Tests that cover it today:
- backend/tests/test_tech_weekly.py

## `search-miss-insights`

**Search-miss insights** (parked, cost class BLAZE)

Why parked: Low value per write and needs the server.

Cost: One write per miss; server route.

Files:
- backend/app/api/v1/lanes/v8.py

Switch on:
1. Deploy the API in full edition.

Tests that cover it today:
- backend/tests/test_roadmaps_requests.py

## `server-rate-limiter`

**Server rate limiter** (parked, cost class BLAZE)

Why parked: No server in free; daily caps are enforced by rules where possible.

Cost: Part of the API cost.

Files:
- backend/app/assistant/service.py

Switch on:
1. Deploy the API in full edition.

Tests that cover it today:
- backend/tests/test_v9_service.py

## `requests-renew-custom-stage-api`

**Requests, renew and custom-stage server APIs** (replaced by a free path; the paid path is dormant, cost class BLAZE)

Why parked: Free edition uses client transactions guarded by rules.

Cost: Part of the API cost.

Files:
- backend/app/api/v1/loans.py
- backend/app/api/v1/lanes/v8.py
- frontend/src/services/loanRenewal.ts
- frontend/src/services/requestRepository.ts

Switch on:
1. Deploy the API in full edition; the app picks the API paths when EXPO_PUBLIC_EDITION=full.

Tests that cover it today:
- backend/tests/test_renew_emulator.py
- backend/tests/test_roadmaps_requests.py

## `assistant-usage-stats`

**Assistant usage stats for the admin** (parked, cost class BLAZE)

Why parked: Needs the server.

Cost: Server counters.

Files:
- backend/app/api/v1/lanes/v9.py

Switch on:
1. Deploy the API in full edition.

Tests that cover it today:
- backend/tests/test_v9_api.py

## `secret-manager`

**Secret Manager** (parked, cost class BLAZE)

Why parked: Free edition has no cloud secrets; the admin tool reads a key from a local path outside the repo.

Cost: Needs Blaze.

Files:
- infra/README.md

Switch on:
1. Follow the Secrets section of infra/README.md.

Tests that cover it today: none specific.

## `store-fees`

**Store fees, EAS and custom domain** (parked, cost class 3P$)

Why parked: Free edition ships the web app on Hosting plus a locally built APK.

Cost: Google Play 25 USD once, iOS 99 USD per year, EAS Update 0 to 19 USD per month, domain about 1 USD per month.

Files:
- frontend/eas.json

Switch on:
1. Create store and EAS accounts; use the eas.json profiles with EXPO_PUBLIC_EDITION=full.

Tests that cover it today: none specific.

## `paid-content-generation`

**Paid summary generation and Haiku tagging batch** (parked, cost class MODEL$)

Why parked: Paid model calls. The rule tagger and key-free golden set stay.

Cost: 3 to 470 USD once for summaries; under 1 USD for tagging.

Files:
- backend/app/topics

Switch on:
1. Decide a budget and bind a model to the file-only tagging hook.

Tests that cover it today:
- backend/tests/test_tagger.py

## `notification-prefs-ui`

**Push and email preference switches** (parked, cost class 3P$)

Why parked: Useless without push and email; hidden in free.

Cost: None by itself.

Files:
- frontend/src/services/notificationRepository.ts

Switch on:
1. Set EXPO_PUBLIC_EDITION=full.

Tests that cover it today: none specific.

<!-- manifest:end -->

## Free later (possible without paying)

- Local scheduled notifications on Android (on device, flag exists and is off).
- Leaderboard computed by the admin tool once a month and written as a pack.
- Hosting as a fallback pack source if Firestore daily reads become the limit.
- Firebase App Check for the web app (free).
- Lazy copy docs (create `books/{copy}` on the first lending event) to cut the first load from about 27.6k to about 5k writes.
