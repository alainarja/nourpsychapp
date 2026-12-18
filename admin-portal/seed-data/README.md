# Demo seed data

One JSON file per collection, matching the MongoDB collections 1:1.
The admin portal loads them into its database (`admin-portal/lib/db/seed.ts`): the in-memory
database at every `npm run dev`, or `npm run seed` for a real database. The app itself no longer
stores data on the device; it reads everything from the portal's API.

## Tokens

Dates are relative to the day the data is loaded, so the demo never goes stale:

| Token | Becomes |
|---|---|
| `@day:-3` | date key 3 days ago, `YYYY-MM-DD` |
| `@iso:-2:10:00` | ISO timestamp 2 days ago at 10:00 local time |
| `@hash:demo123` | placeholder password hash of `demo123` |

The portal's seed resolves these tokens and hashes `@hash:` passwords with argon2.

## Conventions

- `id` is a string. In MongoDB, store it as `_id`, or keep `id` with a unique index.
- References are plain id strings (`proId`, `clientId`, `sellerId`, …).
- Adding a collection: create `<name>.json` and add it to the portal seed (`admin-portal/lib/db/seed.ts`) if it needs special handling.
