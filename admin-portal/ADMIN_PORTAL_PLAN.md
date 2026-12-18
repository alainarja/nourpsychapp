# Shift & Thrive — Admin Portal & API Plan

A **Next.js** web app that does two jobs:

1. **Admin portal:** a web UI where platform admins view, add, edit and remove data.
2. **Backend API:** the mobile app (this Expo repo) stops using its on-device AsyncStorage database and reads and writes through this API instead.

Both run on **MongoDB**. Until a real database exists, the portal starts an **in-memory MongoDB** (`mongodb-memory-server`) and loads it with the app's existing demo data. Switching to a real database later means setting one environment variable.

---

## 1. Architecture

```
┌──────────────────────┐        HTTPS / JSON         ┌───────────────────────────────────┐
│  Expo app (mobile)   │ ──────────────────────────▶ │  Next.js (admin-portal/)          │
│  src/db/api.js       │   /api/v1/*  (JWT bearer)   │                                   │
└──────────────────────┘                             │  app/(portal)/*   admin UI pages  │
                                                     │  app/api/v1/*     mobile API      │
┌──────────────────────┐   cookie session            │  lib/services/*   business rules  │
│  Admin in a browser  │ ──────────────────────────▶ │  lib/db/*         Mongo access    │
└──────────────────────┘   server actions            └─────────────────┬─────────────────┘
                                                                       │ MONGODB_URI
                                                     ┌─────────────────▼─────────────────┐
                                                     │ dev:  mongodb-memory-server        │
                                                     │ prod: MongoDB Atlas                │
                                                     └───────────────────────────────────┘
```

**Key rule:** the admin UI and the mobile API share **one service layer** (`lib/services`). Business rules live in one place: booking clashes, verification, refunds, coverage counting and notifications. Today they are spread across screens and `src/db/actions.js`.

### Recommended stack

| Concern | Choice | Why |
|---|---|---|
| Framework | Next.js (latest stable at scaffold time), App Router, TypeScript | One deployable unit: UI + API |
| DB driver | Official `mongodb` driver (no Mongoose) | Thin, and the data is already plain JSON documents |
| Validation | `zod` schema per collection | Shared by forms, API input and seeding |
| Local DB | `mongodb-memory-server` (a real `mongod` binary, not a mock) | Real Mongo queries and indexes. Can persist to `.data/` between restarts |
| Admin auth | Cookie session (`iron-session` or Auth.js credentials) | Simple. Admins only |
| Mobile auth | JWT access + refresh token | Stateless, works from the app |
| Passwords | `argon2` (or `bcrypt`) | Replaces the placeholder hash |
| UI | Tailwind + shadcn/ui, TanStack Table for data grids | Fast CRUD screens |
| Tests | Vitest + memory server (API/services), Playwright (portal smoke) | Tests run against real Mongo semantics |

### Repo layout

Put the portal in this repo as a sibling folder, so it can read `src/db/seed-data/*.json` directly:

```
shiftandthrive/
  src/                  Expo app (talks to /api/v1 since Phase 6)
  admin-portal/         Next.js app
    app/(auth)/login
    app/(portal)/...    admin pages
    app/api/v1/...      mobile API routes
    lib/db/             client.ts (memory-server fallback), collections.ts, indexes.ts
    lib/schemas/        zod schemas, one per collection
    lib/services/       domain logic (port of src/db/actions.js + AuthContext)
    scripts/seed.ts     loads ../src/db/seed-data with resolveTokens rules
```

### How the "simulated Mongo" works

`lib/db/client.ts`:
- `MONGODB_URI` set → connect to it (Atlas or a local Docker `mongo`).
- Not set (dev) → start `mongodb-memory-server` once and reuse it across hot reloads (cached on `globalThis`). On the first start it seeds from `src/db/seed-data`.
- `DB_PERSIST=1` → the memory server keeps its files in `admin-portal/.data/`, so edits survive restarts.
- `npm run db:reset` wipes the database and reseeds it, like the app's "Reset demo data".

---

## 2. Phases

Each phase ends with something runnable and demoable.

### Phase 0 — Foundations ✅ done

Decisions taken: portal lives in `admin-portal/` in this repo, one Next.js app for portal + API, Vercel + Atlas, single admin role.

- Scaffold `admin-portal/` (Next.js, TS, Tailwind, ESLint) and check the installed version's docs.
- `lib/db/client.ts` with the memory-server fallback described above. Add a `GET /api/health` that reports DB mode (memory / atlas) and collection counts.
- Seed script: port `resolveTokens()` (`@day`, `@iso`, `@hash`) and hash passwords with argon2. Store `id` as `_id`.
- zod schemas for all 22 collections, based on the seed JSON and the data model in `PLAN.md`.
- Indexes: `users.email` (unique); `appointments {proId,date,time}` (unique, partial: status ≠ cancelled); `messages.threadId`; `notifications {userId,read}`.
- Generic repository helpers: `list` (filter, sort, paginate), `get`, `create`, `update`, `remove`. Every write goes through zod.

**Done when:** `npm run dev` starts with an in-memory DB that holds the demo data, and `/api/health` shows the counts.

### Phase 1 — Admin auth & portal shell ✅ done

Built as planned, with these differences: sessions are stored in MongoDB (not iron-session) so they can be revoked; the UI uses small in-house Tailwind components instead of shadcn/TanStack (no extra dependencies, server-rendered tables); the 2FA step is deferred to Phase 7 (real TOTP instead of a fixed demo code); clinical/personal collections are blocked from the generic data browser from the start.

- Login page (the admin users from the seed: `admin@demo.com`), cookie session, sign-out.
- Middleware that protects every `(portal)` route. Optional 2FA code step (`123456` in dev).
- Layout: sidebar, top bar, breadcrumb.
- Reusable **DataTable** (search, filter, sort, pagination) and **RecordForm** (built from the zod schema).
- **Audit log** collection: who changed what and when, written on every admin write. Add it now because every later phase relies on it.
- Dashboard: counts that match the app's admin home (users by role, pending verifications, open reports, appointments, orders).

**Done when:** an admin can sign in, see the live dashboard and sign out. Non-admins are rejected.

### Phase 2 — People: users, professionals, organizations ✅ done

Built as planned. Notes: uploaded license files can't be opened yet (file storage is Phase 7); the portal stores whether a therapist is approved, and the API in Phase 5 enforces it for clients.

Covers everything the app's admin area does today, plus full create/edit/delete.
- **Users:** list/filter by role or status. Detail with edit, suspend/restore, reset password, force email-verified, delete (with the full cascade the app's `deleteAccount` misses: orders, products, reports, org `proIds`, rating recalculation).
- **Therapists: two ways in, one approval gate.** No therapist is visible to clients or bookable until an admin approves them.
  - **Self sign-up in the app** (kept): the account is created **pending**. The therapist completes their profile and uploads license documents, then waits. It appears in the portal's **Approval queue**; the admin approves, or rejects with a reason (the therapist can fix and resubmit). Approval can be revoked later.
  - **Added by the admin**: **Add therapist** form (name, email, psychologist/psychiatrist, title, license, profile, pricing, session length, session types, availability, cancellation policy). The admin vetted them, so the account is created **approved**. It starts with **no password**: the portal shows a one-time **setup code** (valid 7 days) for the admin to send; the therapist uses it in the app to set a password.
  - Therapist page: edit profile, approve / reject / revoke, suspend / restore, new setup code, delete.
- **Organizations:** add (same setup-code flow), plan, seats, sessions per member, provider network (`proIds`, approved therapists only), **members** (invite, deactivate, remove, sessions used).
- **Clients:** list, account details (no clinical data), suspend / restore, delete.

**Done when:** every admin action in the app's admin tabs can also be done in the portal.

### Phase 3 — Content & catalog ✅ done

Built as planned. Notes:
- The app reads everything from `GET /api/v1/content` (public, no personal data, ETag). Promo codes are checked with `POST /api/v1/promo-codes/check`. The app starts using both in Phase 6.
- Note templates now use placeholders (`{{clientName}}`, `{{plan|fallback}}`) instead of code, so the app needs a small renderer in Phase 6.
- Mirror's goal-setting turns stay in the app's code; only topic rules, crisis phrases and fallbacks moved.
- Default content is added to any database whose content collections are empty (including Atlas), so production starts with the same texts as the app.
- Client decisions (17 Dec 2026), built right after Phase 3:
  - **Every marketplace product is reviewed** before clients see it, and again after the seller edits it (Marketplace → To review; approve, or request changes with a note).
  - **Commission:** one default rate in Settings (sessions and marketplace), and the admin can set a therapist's own rates on their page.
  - **Email goes through Resend** (`RESEND_API_KEY`, `EMAIL_FROM`). Setup codes, approvals, rejections, suspensions and product reviews are emailed. Without a key (development) emails land on the portal's Emails page instead.
  - **AI features stay "Coming soon"** (Mirror AI, drafting assistant): not built. The content API reports them as `coming_soon`.

Move hard-coded content into the database so admins can edit it without an app release.
- **Marketplace products** (workshops live/recorded, digital resources): CRUD, publish/unpublish, seats, pricing.
- **App content** now in `src/data/`: assessments, consent texts (versioned, because users accept a specific version), note templates, Mirror replies, match-quiz questions.
- **Settings:** crisis numbers per country (currently fixed to Lebanon), promo codes (currently only `THRIVE10`), platform fee, commission rate.

**Done when:** editing a consent text or promo code in the portal changes what the API returns.

### Phase 4 — Operations, money & moderation ✅ done

Built as planned. Notes:
- **Payments are offline** (client decision, 17 Dec 2026): cash, bank transfer or card terminal, no online charging. Each session and order is **not paid / partially paid / paid**, from the amount received vs the amount due (an employer-covered session is due 0). Payments are recorded by an admin, or by the therapist for their own sessions (Phase 5 API); each record says who received the money.
- Refunds stay as manual "money given back" (partial allowed), listed next to the status. One open refund request per payment. Clients create requests from the app in Phase 5 (`createRefundRequest`).
- Therapist balance = their share (after commission) of money collected for completed sessions and sales, minus what they collected themselves, minus payouts. **Negative = the therapist owes the platform its commission.**
- The app's checkout must stop asking for a card (Phase 6): a booking starts as "not paid".
- Cancelling an employer-covered session gives the session back to the member's plan.
- Demo data: past sessions and all orders are paid, upcoming sessions are not paid.
- Appointments, reviews, orders, payouts and reports now have their own pages and left the generic data browser (so these rules can't be bypassed).

- **Appointments:** list by date/pro/client/status. Cancel, reschedule (keep the payment link), mark completed.
- **Payments:** orders and session payments, **refunds** (the app has none today), employer coverage given back on cancellation.
- **Payouts:** pending/paid, IBAN on file (masked), mark as paid.
- **Reviews:** hide/restore, edit pro replies, automatic rating recalculation.
- **Reports / moderation queue:** resolve or dismiss with a note, and jump to the target.
- **Notifications:** send a broadcast to a role, an org or one user. Message templates.

**Done when:** an admin can handle a refund request and a moderation report from start to finish.

### Phase 5 — Mobile API (`/api/v1`) ✅ done

Built as planned (endpoint list in `admin-portal/README.md`). Notes:
- Tokens: 1-hour access token + 30-day rotating refresh token, both stored as hashes. Suspension, deletion and password changes end every session.
- Bookings and marketplace orders start **not paid** (offline payments). An employer-covered booking claims one plan session atomically and gives it back on cancellation.
- When a client or therapist cancels, money already received is not refunded automatically; the client files a refund request and an admin handles it.
- A therapist records payments only for their own sessions and sales, always as "received by the therapist".
- Organizations get totals only (sessions used, utilization, department totals hidden for groups under 5). They never see who booked, when or with whom.
- License files can't be uploaded yet: `POST /pro/verification` takes document names. Uploads arrive with file storage (Phase 7).
- Not built: push notifications (Phase 7), the AI features ("coming soon").


The service layer gets a public, authenticated JSON API shaped around the app's screens.
- **Auth:** sign-up (a therapist sign-up is always created pending approval), first sign-in with a setup code (sets the password), sign-in, refresh, 2FA, verify email, password reset, change password, delete account (port of `AuthContext.js`). Codes stay `123456` in dev.
- **Endpoints** following `src/db/actions.js`: appointments (book / cancel / reschedule), messages, reviews, notifications, purchases, moods/goals/journey, medications and adherence, notes and prescriptions (pros only), org dashboard (aggregated and anonymised).
- **Server-side permissions:** every query is scoped to the caller (client sees their own records, pro sees their clients, org sees aggregates only).
- **Fixes from the audit, done on the server:**
  - only approved, non-suspended pros are listed and bookable
  - reschedule keeps the payment and sends one "rescheduled" notification
  - suspension ends active sessions
  - notification preferences are respected
  - messaging requires a booking
- Contract tests (Vitest + memory server) for every endpoint.

**Important:** the app currently downloads **whole collections** (`useCollection('users')` in 24 places, `appointments` in 13). That can't continue with a real API: it would expose every user's data. Endpoints must return **scoped, purpose-built** results (e.g. `GET /pros?specialty=…`, `GET /me/appointments`).

**Done when:** every app flow has a tested endpoint.

### Phase 6 — Connect the Expo app ✅ done

Built with one change of plan (client decision, 17 Dec 2026): **API only**. The offline mode was removed instead of kept as a fallback; for demos, run the portal locally (`npm run dev` seeds the demo data). Notes:
- `src/api/client.js` (fetch, token refresh, sign-out on failure) and `src/api/hooks.js` (React Query: `useApi`, `useInvalidate`). Tokens in `expo-secure-store` (`localStorage` on web). `EXPO_PUBLIC_API_URL` defaults to `http://localhost:3000`.
- Every screen reads scoped endpoints with loading and error states. `src/db/db.js`, `actions.js`, `seed.js` and the "Reset demo data" buttons are gone; pure helpers moved to `src/utils/sessions.js`, and the language choice to `src/utils/prefs.js`. The demo data moved to the portal (`admin-portal/seed-data/`).
- 18 Dec 2026: the portal moved to its own repository (github.com/mapos-devs/shiftandthriveadmin); the app repo no longer tracks `admin-portal/`.
- The app's admin area was removed (admins use the portal). Organizations can't sign up in the app; they're created in the portal and use a setup code. Their plan, seats and provider network are read-only in the app.
- Checkout has no card step: it confirms the booking or order, which starts as "not paid", and explains how to pay offline. Badges show paid / partially paid / not paid. The card settings page was removed.
- Therapist payouts are read-only in the app (the admin creates them). Bank details are sent once; the server keeps the last 4 IBAN digits.
- Security settings: turning two-step sign-in on or off needs the password. Login alerts live in `notificationPrefs`. "Sign out other devices" works. Privacy: data export from `GET /me/export`; deleting the account needs the password.
- Not built: resending an organization invite (invited people are covered once they sign up with that email), file uploads (verification documents and products record names only), push notifications (the bell and messages poll every 10–60 s).

Original plan:
- `EXPO_PUBLIC_API_URL` set → the app uses `src/db/api.js` (fetch client + token storage). Not set → the current offline mode keeps working.
- Replace whole-collection reads screen by screen with the scoped endpoints, using React Query for caching and refresh. Do it one role area at a time: client → pro → org → admin.
- Swap `AuthContext` internals for API calls. Store tokens in `expo-secure-store`.
- **Therapist approval in the app:** a therapist who isn't approved yet only sees a "pending approval" screen with their profile and verification documents (no clients, calendar or marketplace). A "Have a setup code?" option on sign-in lets admin-added therapists and organizations choose their password.
- Loading, error and offline states on screens that until now never waited for data.
- Device testing: the phone reaches the dev server by the PC's **LAN IP**, not `localhost`.

**Done when:** an edit made in the portal shows up in the app, and the reverse.

### Phase 7 — Real MongoDB & production hardening (in progress)

Done so far (18 Dec 2026):
- Atlas connection string in `admin-portal/.env.local` (never committed). The live database starts **clean**: indexes, default content and one admin from `npm run admin:create` (client decision: no demo users in the live data).
- **Demo mode** (client request): a switch in Settings moves the portal and the app to a separate demo database. Admin sign-in always uses the live database. Demo emails are never sent; demo codes are `123456`.


- MongoDB Atlas cluster (region and tier depend on the compliance decision in `PLAN.md` §4). Encryption at rest, backups, indexes applied.
- Deploy the portal (Vercel or similar) with secrets in env vars.
- Rate limiting on auth endpoints, CORS limited to the app, security headers.
- Restrict access to **sensitive clinical data** (therapy notes, messages, Mirror chats, prescriptions). Admins should not see their content by default; access needs a reason and is audit-logged.
- Monitoring/logging (e.g. Sentry), plus a data export endpoint for privacy requests.
- Later: integrations from `PLAN.md` §5 (payments, video, push/SMS, file storage). Email is Resend (done). AI stays "Coming soon".

---

## 3. Decisions needed (recommendations in bold)

1. **Same repo (`admin-portal/` folder)** or a separate repo?
2. **One Next.js app for both portal and API**, or split the API out later if needed?
3. Hosting target: **Vercel** + Atlas, or a single VPS?
4. Admin roles: one **admin** role for now, or super-admin / support / finance from the start?
