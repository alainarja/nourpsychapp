# Shift & Thrive — Admin Portal & API

Next.js app: the admin portal and the backend API for the Expo app in the parent folder (see [`../README.md`](../README.md) to run both).
See [`../ADMIN_PORTAL_PLAN.md`](../ADMIN_PORTAL_PLAN.md) for the phased plan.

## Run it

```bash
npm install
npm run dev            # http://localhost:3000
```

No database setup is needed. Without `MONGODB_URI`, the server starts an **in-memory MongoDB** (a real `mongod`, via `mongodb-memory-server`) and loads the app's demo data from `../src/db/seed-data`.

Open <http://localhost:3000> and sign in with the demo admin: `admin@demo.com` / `demo123`.
<http://localhost:3000/api/health> shows the database mode and the record count per collection.

### With the real database (MongoDB Atlas)

Put the connection string in `.env.local` (git-ignored; see `.env.example`):

```bash
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>/
MONGODB_DB=shiftandthrive
```

The database starts empty. Create the first admin, which also adds the indexes and default app content:

```bash
npm run admin:create -- --email you@example.com --name "Your Name"
```

It prints a strong password once. `--reset` gives an existing admin a new password and signs them out everywhere. Atlas only accepts connections from the IP addresses listed under **Network Access**, and from a computer whose clock is correct (otherwise: "certificate is not yet valid").

### Demo mode

**Settings → Demo mode** switches the portal and the app to a separate database, `<MONGODB_DB>_demo`, which is filled with the demo data the first time it's used. Live data is never touched; turning it off switches straight back. While it's on:
- a banner shows on every portal page, and app users are signed out of their real accounts (their tokens live in the other database);
- the demo accounts work (`bella@demo.com`, `nour@demo.com`, … password `demo123`), sign-in codes are `123456`, and no email is sent (it stays on the Emails page);
- admins still sign in with their real account: admin sign-in and sessions always use the live database, so `admin@demo.com` can never get into the portal.

**Reset demo data** reloads it with dates relative to today. Every switch is in the audit log.

## What's in the portal (Phases 1–4)

- **Sign-in** for admins only. Sessions live in MongoDB (`adminSessions`, 12 h), so suspending an admin ends their access immediately. Five failed attempts lock an email for 15 minutes.
- **Dashboard**: accounts by role, upcoming sessions, orders, open reports, items that need attention.
- **Data browser** (`/data`): every collection with search, filters, sorting and pages; view, edit, create and delete records. Forms are generated from the zod schemas, so they always match what MongoDB accepts.
  - Clinical and personal records (notes, messages, Mirror chats, assessments, medications, moods, goals) are **restricted** and not browsable.
  - Passwords are never sent to the browser. Accounts are created, suspended and deleted from the People pages, not here.
- **Therapists** (`/therapists`): an approval queue for therapists who signed up in the app (approve, or reject / revoke with a reason that is sent to them), and **Add therapist** for therapists the admin vetted (created approved, no password). Only approved, active therapists will be shown to clients and be bookable (enforced by the API in Phase 5).
- **Setup codes**: one-time, 7-day codes (only a hash is stored) that let an account with no password, or a locked-out user, choose a password in the app. Generating a new one cancels the old one.
- **Clients** (`/clients`): account details, employer coverage, session counts. No clinical data.
- **Organizations** (`/organizations`): plan and seats, members (adding an email that already has a client account links it and starts coverage), and the provider network (approved therapists only).
- **Every account**: suspend / restore (the user is notified), delete with everything it owns. Deletion is blocked while sessions are still upcoming, removes the person from org networks and recalculates therapist ratings.
- Domain logic lives in `lib/services/` and takes the database and acting user explicitly, so the mobile API (Phase 5) reuses it.
- **Content** (`/content`): everything the app used to hard-code, editable without a release.
  - **Consents** are versioned: edit a draft, publish it (the old version is retired, never changed), optionally ask everyone to accept again.
  - **Crisis lines** per country, **promo codes**, **assessments**, **note templates** (`{{placeholders}}`) and **Mirror replies**, edited in the data browser with extra validation.
- **Settings** (`/settings`): platform fee, marketplace commission, default country, Mirror crisis phrases (with a message tester), and the matching vocabulary shared by therapist profiles and the Find My Match quiz.
- **Marketplace** (`/marketplace`): every product is reviewed before it's listed (approve, or request changes with a note); sales, seats left, hide / list again.
- **Commission**: default rates in Settings, per-therapist rates on the therapist's page.
- **Appointments** (`/appointments`): upcoming / past / “not closed”; cancel (with refund or employer-plan return), reschedule (payment kept, one notification each), mark completed.
- **Money** (`/money`): payments are offline. Every session and order is not paid / partially paid / paid; record money received (cash, transfer …, by the platform or the therapist) or given back. Refund-request queue, therapist balances (including commission owed by therapists who collected directly) and payouts.
- **Reviews** (`/reviews`): hide / show (rating recalculated), edit or remove a reply.
- **Reports** (`/reports`): look at what was reported and resolve (hide review, suspend account, unlist product, remove message) or dismiss, with a note.
- **Notifications** (`/notifications`): send to a role, an organization's members or one person, optionally by email, from reusable templates.
- **Emails** (`/emails`): log of everything sent through Resend; in development, the emails themselves.
- **App API so far:** `GET /api/v1/content?country=LB&role=client` (all of the above, public) and `POST /api/v1/promo-codes/check`.
- **Audit log** (`/audit`): every create / update / delete with a field-level diff, and every sign-in attempt. Each record page shows its own history.

| Setting (`.env.local`, see `.env.example`) | Effect |
|---|---|
| *(nothing)* | In-memory database, demo data loaded on each start |
| `DB_PERSIST=1` | In-memory database keeps its files in `.data/mongo`, so edits survive restarts |
| `MONGODB_URI=…` | Use a real MongoDB (e.g. Atlas). It is never seeded automatically |
| `RESEND_API_KEY=…` | Send email through [Resend](https://resend.com). Without it, emails are kept on the portal's **Emails** page and nothing is delivered (in production, sending fails and is logged) |
| `EMAIL_FROM=…` | Sender, e.g. `Shift & Thrive <no-reply@yourdomain.com>` (the domain must be verified in Resend) |

## App API (Phase 5)

JSON API for the Expo app under `/api/v1`. Routes are declared in `lib/api/endpoints/*` and served by `app/api/v1/[...path]/route.ts` (`/content` and `/promo-codes/check` keep their own files).

- **Auth:** `Authorization: Bearer <accessToken>`. Access tokens last 1 hour, refresh tokens 30 days. `POST /auth/refresh` rotates both, and an old refresh token stops working. Only hashes are stored (`appSessions`). Suspension, deletion, password reset and password change sign the user out everywhere. Admin accounts can't use the app API.
- **Codes:** email verification, two-step sign-in and password reset use 6-digit codes. Each lasts 10 minutes and allows 5 tries. The code is `123456` in development (no `RESEND_API_KEY`); otherwise it is random and emailed.
- **Errors:** `{ error, fields? }` with status 400 (input), 401 (sign in again), 403 (not allowed), 404, 409 (conflict, e.g. slot taken), 429 (too many sign-in attempts).
- **Lists:** scoped to the caller and capped (`?limit=` up to 50, `?before=<createdAt>` with the `next` cursor). No endpoint returns a whole collection.

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/sign-up` (a therapist starts pending), `/auth/sign-in` (→ tokens, or `{needsTwoFactor, challengeId}`), `/auth/two-factor`, `/auth/setup-code` (first sign-in for admin-added accounts), `/auth/refresh`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/sign-out`, `/auth/verify-email` (+`/resend`), `/auth/change-password`, `PUT /auth/two-factor` |
| Me | `GET/PATCH/DELETE /me`, `POST /me/consents`, `GET /me/notifications`, `POST /me/notifications/:id/read`, `POST /me/notifications/read-all` |
| Client | `GET /pros` (approved only; `?covered=1` for the employer network), `GET /pros/:id`, `GET /pros/:id/slots?date=`, favorites, `GET /me/appointments?when=`, `POST /appointments` (not paid; employer-covered when eligible), `POST /appointments/:id/cancel / reschedule / review`, `POST /refund-requests`, `GET /products`, `POST /products/:id/purchase`, `GET /me/purchases`, moods, goals, `GET /me/journey`, assessments (scored on the server), Mirror, medications (taken / reminders) |
| Therapist | `GET /pro/dashboard`, `/pro/calendar`, `/pro/clients`, `/pro/clients/:id`, notes, clinical profile, assessments, medications and prescriptions (psychiatrists), `POST /appointments/:id/complete`, `POST /appointments/:id/payments` and `/orders/:id/payments` (money they received), `DELETE /payments/:id`, reviews and replies, products (every change goes to review), `/pro/sales`, `/pro/earnings`, `POST /pro/verification` |
| Organization | `GET /org/dashboard` (totals only; groups under 5 hidden), `GET/POST /org/members`, `PUT /org/members/:id/active`, `DELETE /org/members/:id`, `GET /org/providers` |
| Shared | `GET /me/threads`, `GET/POST /messages/:userId` (needs a session together; includes today's online session for the call button), `POST /messages/:userId/read`, `GET /me/contacts`, `GET /me/receipts` (+`/:id`; clients: purchases, therapists: completed sessions and sales), `GET /me/export` (all my data), `POST /auth/sign-out-others`, `POST /reports` |

Added while connecting the app (Phase 6): `GET /pros/:id/slots?from=&days=` (up to 31 days in one call), `canMessage` on `GET /pros/:id`, the review on `GET /appointments/:id`, `GET /pro/growth`, sold counts on `GET /pro/products`, `DELETE /pro/prescriptions/:id` (drafts), `PATCH /me/moods/:id`, `DELETE /me/mirror`, `GET /pro/products/:id`. Mirror's goal-setting turn runs on the server: when Mirror asks for a goal, the next message is saved as a goal.

**CORS:** the API answers browser preflights for the app's web build. In development any origin is allowed; in production only the origins listed in `API_CORS_ORIGINS` (comma-separated).

Notification preferences (`notificationPrefs`) are respected for every notification the server creates; cancellations and account notices always go through. `tests/api.test.ts` calls every route and fails if one is left untested.

## Scripts

| Command | What it does |
|---|---|
| `npm run admin:create -- --email … --name …` | Creates a portal admin in the database at `MONGODB_URI` (from `.env.local`) and prints its password once (`--reset` for a new password) |
| `npm run db:reset` | Reloads the demo data into the running dev server's database. With `MONGODB_URI` set it seeds that database instead (requires `--yes`) |
| `npm test` | Vitest against a throwaway in-memory MongoDB |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |

## Layout

```
proxy.ts             redirects to /login when there is no session cookie (optimistic check)
app/login            admin sign-in
app/(portal)         signed-in pages: dashboard, therapists, clients, organizations, data browser, audit log
app/actions          server actions (sign in/out, records, people)
lib/services         domain logic shared by portal and API: therapists, accounts, organizations, setup codes
lib/people           People form parsing and fixed option lists
lib/content          default content (from the app's src/data) and Content/Settings form parsing
lib/auth             credential check + lockout, database-backed sessions, requireAdmin()
lib/admin            portal data access (every function re-checks the session and writes the audit log),
                     collection config, schema-driven form fields
lib/audit.ts         audit log writes, diffs, queries
components/          UI pieces (tables, forms, audit list)
app/api/health       GET  database status
app/api/dev/reset    POST reload demo data (local in-memory database only)
app/api/v1           the app's API (Phase 3: content, promo-code check)
lib/schemas/         zod schema per collection (22), the single source of truth for record shapes
lib/db/client.ts     connection: MONGODB_URI or in-memory fallback
lib/db/seed.ts       loads ../src/db/seed-data (@day / @iso / @hash tokens, argon2 passwords)
lib/db/indexes.ts    unique email, no double-booking, lookup indexes
lib/db/repository.ts validated list / get / create / update / remove
lib/password.ts      argon2 hash + verify
tests/               Vitest
```

Records keep the app's string ids (`client_bella`, `pro_nour`). In MongoDB they are stored as `_id`, and code always sees `id`.
Demo accounts and passwords are the same as in the app (`admin@demo.com` / `demo123`, …).
