# Shift & Thrive — Admin Portal & API

Next.js app that will be the admin portal and the backend API for the Expo app in the parent folder.
See [`../ADMIN_PORTAL_PLAN.md`](../ADMIN_PORTAL_PLAN.md) for the phased plan.

## Run it

```bash
npm install
npm run dev            # http://localhost:3000
```

No database setup is needed. Without `MONGODB_URI`, the server starts an **in-memory MongoDB** (a real `mongod`, via `mongodb-memory-server`) and loads the app's demo data from `../src/db/seed-data`.

Check it: <http://localhost:3000/api/health> shows the database mode and the record count per collection.

| Setting (`.env.local`, see `.env.example`) | Effect |
|---|---|
| *(nothing)* | In-memory database, demo data loaded on each start |
| `DB_PERSIST=1` | In-memory database keeps its files in `.data/mongo`, so edits survive restarts |
| `MONGODB_URI=…` | Use a real MongoDB (e.g. Atlas). It is never seeded automatically |

## Scripts

| Command | What it does |
|---|---|
| `npm run db:reset` | Reloads the demo data into the running dev server's database. With `MONGODB_URI` set it seeds that database instead (requires `--yes`) |
| `npm test` | Vitest against a throwaway in-memory MongoDB |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript |

## Layout

```
app/api/health       GET  database status
app/api/dev/reset    POST reload demo data (local in-memory database only)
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
