# Shift & Thrive

Expo (SDK 58) app for clients, therapists and organizations. The admin portal and the API it talks to are a separate repository: [mapos-devs/shiftandthriveadmin](https://github.com/mapos-devs/shiftandthriveadmin).

The app keeps no data on the device: everything comes from the portal's API (`/api/v1`). Admins work in the portal; admin accounts can't sign in to the app.

## Run it locally

1. Clone the portal into `admin-portal/` (git-ignored here) and start it. It also serves the API and, without `MONGODB_URI`, loads demo data into an in-memory database:

   ```bash
   git clone https://github.com/mapos-devs/shiftandthriveadmin.git admin-portal
   cd admin-portal
   npm install
   npm run dev          # http://localhost:3000
   ```

2. Start the app in another terminal:

   ```bash
   npm install
   npx expo start       # press w for web
   ```

The app talks to `http://localhost:3000` by default. Set **`EXPO_PUBLIC_API_URL`** to use another server, for example in `.env.local`:

```bash
EXPO_PUBLIC_API_URL=http://192.168.1.20:3000
```

**On a phone (Expo Go or a development build), `localhost` is the phone itself.** Use your computer's LAN IP (Windows: `ipconfig`, macOS: `ipconfig getifaddr en0`), keep the phone on the same Wi-Fi, and allow port 3000 through the firewall. Restart `npx expo start` after changing the variable.

`expo-secure-store` (where sign-in tokens live) is a native module. Expo Go includes it; a custom development build needs rebuilding after installing it.

## Demo accounts (local only)

Password `demo123` for all of them. Development email codes are always `123456`.

| Role | Email |
|---|---|
| Client | `bella@demo.com` |
| Therapist (psychologist) | `nour@demo.com` |
| Therapist (psychiatrist) | `karim.h@demo.com` |
| Organization | `hr@acme.demo` |
| Admin (portal only) | `admin@demo.com` |

On the real database these accounts exist only while **demo mode** is on (portal → Settings → Demo mode); see the portal's README.

With the local in-memory database, restarting the portal's dev server resets the demo data (unless `DB_PERSIST=1`). `npm run db:reset` in `admin-portal/` reloads it without a restart.

## How the app is organized

- `src/app/`: screens (Expo Router). `(auth)` holds sign-in, sign-up, setup codes and consent; `client/`, `pro/` and `org/` hold each role's tabs.
- `src/api/client.js`: fetch client. It adds the access token, refreshes it once on a 401, and signs out when the refresh fails.
- `src/api/hooks.js`: React Query helpers. `useApi(path)` reads; `api(method, path, body)` writes; `useInvalidate()(...paths)` refreshes the screens that show that data.
- `src/context/AuthContext.js`: the signed-in user, sign-in flows (two-step, setup codes, email verification, consent), profile updates.

Online sessions take place on Google Meet, Zoom or similar: the therapist adds the meeting link (and passcode) to the session in the app. Payments are offline (cash, card at the session, bank transfer). Bookings and orders start as "not paid", and the therapist or Shift & Thrive records payments. Mirror AI and the drafting assistant are marked "coming soon".

## Updates over the air

Builds include `expo-updates`, so JavaScript changes reach installed apps without a new build. They download on launch and apply the next time the app opens:

```bash
npm run update:preview      # internal APKs (preview channel)
npm run update:production   # store builds
```

The API address comes from the EAS environment of the same name (`EXPO_PUBLIC_API_URL`, set with `eas env:create`), not from `eas.json`. A new build is needed only when native code changes (a new native module, app.json plugins or permissions); bump `version` in app.json then, so old builds don't receive updates they can't run.

## Checks

```bash
npx expo lint
```
