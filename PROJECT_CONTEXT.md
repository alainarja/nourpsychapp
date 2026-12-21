# Shift & Thrive — Project context

Read this first. It explains what the product does, how the two codebases fit together, which services run it, and the rules for working on it. Details live in each repo's README; this file is the map.

> Kept identical in both repos (`shiftandthrive/PROJECT_CONTEXT.md` and `admin-portal/PROJECT_CONTEXT.md`). When you change one, copy it to the other.
> `PLAN.md` in the app repo describes the early offline prototype (AsyncStorage, simulated data). It is **historical**; this file and the READMEs describe the current system.

---

## 1. What the product is

A mental-health platform (launch market: Lebanon, English + Arabic) with four kinds of users:

| Role | Where | What they do |
|---|---|---|
| **Client** | Mobile app | Find a therapist (Find My Match quiz, search), book sessions, message their therapist, mood check-ins, goals, assessments, medications, marketplace (workshops + digital resources), reviews, refunds |
| **Therapist** (`role: 'pro'`, `proType: psychologist \| psychiatrist`) | Mobile app | Get verified (license documents), set availability and prices, manage calendar and clients, clinical notes, assessments, prescriptions (psychiatrists), record payments, sell products, see earnings |
| **Organization** (`role: 'org'`) | Mobile app | Employer plan: seats, members (covered sessions), provider network, anonymised dashboard |
| **Admin** | Admin portal (web) only | Approve therapists and products, manage everything, money, content, moderation. Admin accounts can't sign in to the app |

Not built yet / placeholders: online payment (all money is recorded by hand), profile photos, workshop video recordings, files over 4 MB, Mirror AI and the drafting assistant ("coming soon"), real-time chat (messages poll), push notifications, iOS build. Arabic covers auth, settings and tabs; other screens are still English.

---

## 2. Codebases

```
shiftandthrive/                     ← App repo: github.com/alainarja/nourpsychapp
  src/app/                            Expo Router screens (every file is a route)
  src/api/                            client.js (fetch + tokens), hooks.js (React Query), files.js (uploads)
  src/context/AuthContext.js          signed-in user and all sign-in flows
  src/components/, src/i18n/ (en, ar), src/utils/, src/data/ (static fallbacks)
  app.json, eas.json                  Expo + EAS config
  admin-portal/                       ← SEPARATE repo, git-ignored here: github.com/mapos-devs/shiftandthriveadmin
    app/(portal)/                       admin pages
    app/api/v1/[...path]/route.ts       the app's API dispatcher
    lib/api/endpoints/*.ts              API routes (account, care, wellbeing, pro, org, marketplace, files)
    lib/services/*.ts                   domain logic shared by portal and API
    lib/schemas/*.ts                    zod schema per MongoDB collection (single source of truth)
    lib/db/, lib/storage/, lib/email/, lib/auth/, lib/admin/
    tests/api.test.ts                   calls every API route; fails if a route is untested
```

- **App repo:** work happens on branch `admin-portal` (pushed to `origin/admin-portal`); `main` is the default branch. Older branches `client-feedback-round-1..3` hold earlier design rounds.
- **Portal repo:** branch `main`. Every push to `main` deploys to production on Vercel.
- `android/` and `dist/` in the app repo are generated and git-ignored. Never edit `android/`/`ios/` (Continuous Native Generation; configure via `app.json`).
- `credentials.json` + `credentials/` hold the Android signing keystore (git-ignored, used by EAS with `credentialsSource: local`). Never commit or print them.

---

## 3. Infrastructure

```
 Phone (Android APK, Expo)                       Admin (browser)
   │  HTTPS JSON, Bearer tokens                     │  cookie session
   ▼                                                ▼
 Vercel project "shiftandthriveadmin" (team alain-mapostech-s-team)
   Next.js 16 — admin portal pages + API at /api/v1
   https://shiftandthriveadmin.vercel.app
   │                     │                          │
   ▼                     ▼                          ▼
 MongoDB Atlas        Vercel Blob (PRIVATE store)  Resend (email) — NOT working yet
  db: MONGODB_DB       license docs, product files  (no domain; key invalid)
  demo: <db>_demo
 Expo / EAS (account "alainarja", project id baecb8bf-70dd-44db-a16a-3a36feef37d6)
   builds (APK), over-the-air updates (channels preview / production)
```

| Service | Used for | Config |
|---|---|---|
| **Vercel** | Hosts the portal + API. Git-connected to `mapos-devs/shiftandthriveadmin` `main` | Env (Production, Preview): `MONGODB_URI`, `MONGODB_DB`, `RESEND_API_KEY`, `EMAIL_FROM`, `BLOB_STORE_ID`, `BLOB_WEBHOOK_PUBLIC_KEY`. Optional: `API_CORS_ORIGINS` (web build origins) |
| **MongoDB Atlas** | All data. Live database = `MONGODB_DB`; demo mode uses `<MONGODB_DB>_demo` | Atlas Network Access must allow the caller's IP. Possibly free tier (no automatic backups) — check before real data matters |
| **Vercel Blob** | Private file storage. Store connected to the project sets `BLOB_STORE_ID`; the SDK authenticates with Vercel's OIDC token, so it only works from deployments (locally it falls back to MongoDB `fileData`). The store **must be private** (a public store rejects `access: 'private'`) | `lib/storage/index.ts` |
| **Resend** | Transactional email (codes, approvals, notices). Not usable until there is a domain; the current key is rejected. Codes are relayed by admins meanwhile (see §6) | `lib/email/send.ts` |
| **EAS (Expo)** | Android builds and OTA updates. `runtimeVersion` policy `appVersion` | `eas.json` profiles: development, preview (APK, channel preview), production (channel production). `EXPO_PUBLIC_API_URL` comes from EAS environment variables of the same name (also in `eas.json` env) |

App identifiers: name "Shift & Thrive", slug `shiftandthrive`, scheme `shiftandthrive`, Android package `com.shiftandthrive.app`, current version **1.1.0** (bump when native modules change). No iOS bundle id / Apple account yet.

---

## 4. The app (Expo SDK 58, Expo Router, React Query)

- **No local data.** Everything comes from the API. `src/api/client.js`: base URL `EXPO_PUBLIC_API_URL` (default `http://localhost:3000`), access token in SecureStore (localStorage on web), one silent refresh on 401, sign-out if refresh fails. `api(method, path, body, { raw })` sends raw bytes for uploads.
- **Reading/writing:** `useApi(path)` (React Query; refetches stale data on screen focus and app foreground, `STALE_MS` 10 s), `useAction`, `useInvalidate()(...paths)` after writes.
- **Onboarding gate:** sign-up → verify email (6-digit code) → consents → role area. Therapists then see **License verification** until approved. Admin-created accounts sign in first with a **setup code**.
- **Screens by area** (`src/app/`):
  - `(auth)/`: welcome, pro-welcome, sign-up, sign-in, verify-email, consent, two-factor, forgot-password, setup-code
  - `client/`: tabs home, explore (marketplace), therapy (sessions), mirror, profile; find-match, match-quiz, therapist/[id], product/[id], purchases, journey, medications, review/[apptId]
  - `pro/`: tabs home, calendar, clients, marketplace, more; client/[id], availability, verification, profile, product-form, earnings, payouts, reviews, growth, tools, clinical-tools, assistant
  - `org/`: tabs home, members, providers, plan, more
  - shared: messages/, call/[apptId] (online session screen), checkout, receipts/, notifications, settings/, crisis, assessment/[type]
- **Files** (`src/api/files.js`): `pickAndUpload(purpose)` (expo-document-picker → POST /uploads ticket → PUT bytes), `openFile(id)` (short-lived link opened in the browser).

---

## 5. The admin portal and API (Next.js 16, MongoDB driver, zod)

> Next.js 16 has breaking changes vs. older versions — read `node_modules/next/dist/docs/` before writing Next code (see `admin-portal/AGENTS.md`). Pages that read data at request time must be wrapped in `<Suspense>` (the build fails on uncached data otherwise).

**Portal pages** (`app/(portal)/`): Dashboard · Therapists (approval queue, add therapist, documents, commission) · Clients · Organizations · Appointments (cancel, reschedule, complete) · Money (payments, refunds, refund requests, therapist balances, payouts) · Marketplace (product review, files) · Reviews · Reports (moderation) · Notifications (broadcasts, templates) · Content (consents with versions, crisis lines, promo codes, assessments, note templates, Mirror replies) · Settings (fees, commission, Mirror safety, matching vocabulary, **File storage** check, **Demo mode**) · Emails (log) · **Sign-up codes** (`/codes`) · Data browser (`/data`, clinical collections restricted) · Audit log. `/files/:id` opens a stored file for admins.

**API** (`/api/v1`, routes in `lib/api/endpoints/`, full table in the portal README):
- Auth: opaque access (1 h) + refresh (30 days) tokens, only hashes stored (`appSessions`); suspension/deletion/password change sign out everywhere. Errors are `{ error, fields? }` with 400/401/403/404/409/429.
- Areas: account & me, client care (pros, slots, appointments, reviews, refunds), wellbeing (moods, goals, assessments, Mirror, medications), pro (dashboard, clients, notes, prescriptions, payments, verification, earnings), org, marketplace, files, messages, receipts, reports.
- Writes go through `repository()` (zod-validated) and `auditedCreate/auditedUpdate` (audit log). `ServiceError` → HTTP 400.
- Only therapists matching `BOOKABLE` (`role: pro`, `verified`, `verificationStatus: approved`, not suspended) are listed/bookable, and only their products are listed.

**Collections** (`lib/schemas/index.ts`): users, orgMembers, appointments, reviews, notes, assessments, medications, prescriptions, clinicalProfiles, medLogs, medReminders, moods, goals, chats, favorites, products, orders, paymentMethods, payouts, messages, notifications, reports, consentDocuments, assessmentDefinitions, noteTemplates, mirrorRules, crisisLines, promoCodes, settings, paymentRecords, refunds, refundRequests, broadcasts, messageTemplates, files. Plus internal: appSessions, adminSessions, authCodes, emailLog, fileLinks, fileData, audit, _meta.

---

## 6. How the main workflows work

- **Therapist onboarding:** signs up in the app (starts `pending`) → verifies email → consents → uploads license + degree (PDF/photo) and license number → submits → admin opens the documents on the therapist page and approves/rejects (with reason; the therapist is notified) → once approved they appear to clients. Admins can also **Add therapist** (created approved, no password) and give them a **setup code** (7 days) to choose a password in the app.
- **Codes without email:** sign-up / sign-in / password-reset codes are 6 digits, normally 10 minutes. While email can't be sent (now), the code stays readable for **24 hours** and is listed on **Sign-up codes**; the admin checks the person's identity and passes the code by WhatsApp/phone. Emailed codes are stored only as hashes. In development and demo mode the code is always `123456`.
- **Booking & payment:** client picks a slot → appointment starts **not paid** (or employer-covered if the client is an org member with sessions left) → the therapist or admin records money received (cash, card at session, transfer; partial allowed) → receipts. Platform fee from Settings is added at checkout; commission (default in Settings, per-therapist override) is tracked in therapist balances/payouts.
- **Cancellation & refunds:** late-cancel rules from the therapist's cancellation hours; clients can request a refund from a receipt; admins process refunds (Money) and employer-plan sessions are returned.
- **Online sessions:** no built-in video. The therapist adds a Google Meet/Zoom link and optional passcode to the session (`PUT /appointments/:id/meeting`); the client gets a notification and opens it from the session screen.
- **Marketplace:** therapists create workshops (live/recorded) or digital resources (with an uploaded file); every create/change goes to admin review; listed after approval; clients buy (order not paid unless free) and open the resource file from its page once bought.
- **Files:** POST `/uploads` (PDF/JPG/PNG/WebP/HEIC, ≤ 4 MB) → PUT bytes to `/uploads/:id` (magic bytes checked) → stored privately in Blob under `<purpose>/<ownerId>/<id>.<ext>`. GET `/files/:id/link` checks owner / admin / buyer and returns a 10-minute presigned link. Replaced verification documents are deleted.
- **Organizations:** admin creates the org with plan and seats; members added by email (existing client accounts are linked and covered); provider network = approved therapists; org dashboard shows only aggregates (groups < 5 hidden).
- **Demo mode** (Settings): switches portal and app to `<db>_demo` filled with made-up data (`bella@demo.com`, `nour@demo.com`, `karim.h@demo.com`, `hr@acme.demo`, password `demo123`, codes `123456`). Live data is untouched; admins always sign in against the live database. **Must be OFF for real testers.**

---

## 7. Operating it

**Local development**
```bash
# portal (serves API too). No MONGODB_URI → in-memory MongoDB with demo data
cd admin-portal && npm install && MONGODB_URI= npm run dev        # http://localhost:3000, admin@demo.com / demo123
# app
npm install && npx expo start                                     # w = web; Expo Go on a phone
```
`admin-portal/.env.local` (git-ignored, never commit) points at the **live Atlas database** — start the dev server with `MONGODB_URI=` empty unless you really mean to use live data.

**Testing on the connected Android phone:** `adb reverse tcp:3000 tcp:3000` and `tcp:8081 tcp:8081`, open `exp://127.0.0.1:8081` in Expo Go (for local code), or use the installed APK (talks to production). Remove the reverses afterwards (`adb reverse --remove-all`).

**Checks before calling anything done**
- App: `npx expo lint`
- Portal: `npx tsc --noEmit`, `npx eslint .`, `npx vitest run` (in-memory MongoDB), `npm run build`

**Deploying**
- Portal: commit on `main` and push → Vercel deploys automatically (~1 min). Pushing to `mapos-devs/...` needs the user's GitHub credentials: from Claude Code the push may hang — ask the user to run `! git push origin main` in the `admin-portal` folder. Env changes need a redeploy (`npx vercel@latest redeploy shiftandthriveadmin.vercel.app --target production`).
- App JavaScript changes: `npm run update:preview` (installed preview APKs) / `npm run update:production`. They download on launch and apply on the next launch.
- New native module / app.json plugin change: bump `version` in app.json, then `npx eas-cli@latest build --profile preview --platform android`. Users must install the new APK once.
- First admin on an empty database: `cd admin-portal && npm run admin:create -- --email … --name …` (prints the password once).

**Status checks:** `https://shiftandthriveadmin.vercel.app/api/health` (database mode, storage mode, record counts). Settings → File storage → "Test file storage" (round trip on Blob). `npx vercel@latest logs --since 10m` for production errors.

---

## 8. Rules for agents working here

- Expo APIs change every SDK: read `AGENTS.md` and the versioned docs (`https://docs.expo.dev/versions/v58.0.0/`) before touching Expo/EAS/RN APIs. Use `npx expo install <pkg>` to add packages.
- Never commit `.env.local`, `credentials.json`, `credentials/`, or the untracked root `tsconfig.json`.
- Never type real passwords or the admin's credentials into any app/portal; demo credentials only against localhost or demo mode. Test accounts on production must be agreed with the user and removed afterwards.
- Don't kill all `node.exe` processes on this machine — stop only processes you started (filter by command line).
- Clinical data (notes, messages, Mirror chats, assessments, medications, moods, goals) is restricted: never expose it in admin listings, logs or analytics.
- Files must stay private (no public Blob URLs). Keep the 4 MB limit unless uploads move to direct-to-Blob presigned uploads.
- Commits end with the co-author line required by the session; push only when the user asks.
- Write UI text in plain, friendly English (Arabic strings in `src/i18n/ar.js`).

**Client feedback** arrives as WhatsApp voice notes (Lebanese Arabic mixed with English) plus screenshots, usually dropped in `~/Downloads/shiftandthrive`; each voice note follows the screenshot it refers to. The design target is the client's mockup board: beige/cream + navy, arch/sea/plant imagery.

---

## 9. Current status (2026-12-21)

- App 1.1.0 preview APK built and installed on the test phone; OTA updates working.
- Portal live on Vercel with the private Blob store; uploads tested end-to-end on production.
- Workflows audited end-to-end (client ↔ therapist ↔ admin ↔ organization) and passing.
- Ready for a **closed** client test (small group on Android). Before an open launch: a domain + working Resend key, iOS/TestFlight, Atlas backups, demo mode off, test accounts removed, and the missing features listed in §1.
