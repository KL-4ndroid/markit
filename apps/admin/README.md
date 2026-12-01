# A00-06 isolation spike (not a released admin console)

Run from repository root using Node 24 and the existing lockfile:
```sh
npm ci --no-audit --no-fund
(cd apps/admin && node ../../node_modules/next/dist/bin/next build --webpack)
node scripts/verify-admin-isolation.mjs admin
```
The fixture has no authentication, data connection, live API, cookies, administrative action, or deployment configuration. Do not deploy as a production admin app. The root app retains its existing build and lockfile. Admin uses a separate Next project directory, TS project and .next output; no new dependency or workspace migration. Independent deployment packaging and environment isolation remain a later gate.
