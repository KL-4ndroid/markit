# A00-06 isolation spike (not a released admin console)

Run from repository root using Node 24 and the existing lockfile:
```sh
npm ci --no-audit --no-fund
(cd apps/admin && node ../../node_modules/next/dist/bin/next build --webpack)
node scripts/verify-admin-isolation.mjs admin
```
The fixture has no authentication, data connection, live API, cookies, administrative action, or deployment configuration. Do not deploy as a production admin app. The root app retains its existing build and lockfile. Admin uses a separate Next project directory, TS project and .next output; no new dependency or workspace migration. Independent deployment packaging and environment isolation remain a later gate.

## A01-01 design-only shell
Local development (Node 24, root dependencies installed):
```sh
cd apps/admin
node ../../node_modules/next/dist/bin/next dev --webpack --hostname 127.0.0.1 --port 3101
``
Visit http://127.0.0.1:3101/design-preview. This route returns not found in a production build. All values are fixed design placeholders, never real operational data. The root page explicitly remains unavailable; no sign-in, role override, admin API or remote provider connection. Run `node scripts/smoke-admin-unavailable.mjs` from the root after an admin production build. Dedicated environment, admin identity and deployment are not yet accepted.
