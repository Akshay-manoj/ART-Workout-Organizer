# ART Workout Organiser

ART Workout Organiser is a mobile-first workout tracker with training plans, rest timers,
progress history, offline logging, and cross-device sync.

## Local development

Use the Node version in `.nvmrc`. Copy `.env.example` to `.env.local` and set
`DATABASE_URL`, `NEON_AUTH_BASE_URL`, and `NEON_AUTH_COOKIE_SECRET` for a development
Neon project with Auth enabled. Set `DATABASE_URL_UNPOOLED` for migrations if your
runtime connection is pooled.

```sh
npm ci
npm run db:migrate
npm run dev
```

Open http://localhost:3000. Use `npm run lint`, `npm test`, and `npm run build` to
check changes. Test app installation and offline behavior against a production build.

## Release

1. Rotate the Neon credential previously committed in the public environment template
   and update any deployments that used it. Review Neon access logs where available.
2. Configure separate Neon projects or isolated environments for staging and production.
   Give the runtime role access to the sync tables and revision sequence. Use a separate
   role for schema changes.
3. Set the environment variables on the host, configure Neon Auth for the deployment
   origin and password reset URL, and enable account deletion. Run
   `npm run db:migrate` against the target database **before** deploying the app.
4. Set `SUPPORT_EMAIL` to a monitored address. Review the in-app privacy information
   and publish your actual retention and backup policy before a public launch.
5. Verify email signup, password reset, and account deletion on staging. On iPhone Safari
   and Android Chrome, sign in, install the app, log a workout offline, close and reopen
   it, reconnect, and confirm the workout on a second device. Repeat across a deployment.
   Verify that backup export works when storage is unavailable.
6. Monitor errors from auth, sync, and account deletion. Keep credentials, session
   cookies, and workout payloads out of logs.

## Recover an interrupted account deletion

A row in `account_deletions` with no `completed_at` date blocks sync and records a
deletion that needs attention. Monitor pending rows. After verifying that no deletion is
still running, check the user ID in Neon Auth using the operator console.

- If Neon Auth confirms the user was deleted, delete that user's `sync_records` and
  set `account_deletions.completed_at` in one database transaction. Keep the completed
  row so cached sessions cannot recreate the workout data.
- If Neon Auth confirms the user still exists and the deletion failed, remove the
  pending row so the user can retry. Leave the row pending while the Auth outcome
  remains uncertain.

Users can export a local JSON backup from **History**. Account deletion removes synced
records and clears the initiating device after the server confirms completion. Other
offline devices may still hold local copies.
