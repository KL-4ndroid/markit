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

## Integrated runtime candidate
Admin builds with Next standalone output. From root after building, run `node scripts/smoke-admin-unavailable.mjs` to copy the standalone artifact and static assets into a temporary directory outside the repository, start it with a minimal environment, verify CSS and disabled API, and remove the temporary package. Overview is a real route but has no enabled identity/data/audit/quota adapters and returns 503. Never deploy this candidate with real credentials. Dedicated Vercel and Supabase staging are not provisioned.

## A01-02 login design preview
Use the local development command above, then visit http://127.0.0.1:3101/design-preview/login. The controls illustrate first-use enrollment and returning-user verification, cancellation, failure, expiry and completion. No actual credentials can be entered; no network request or administrator authorization occurs. Production builds must return 404. Run `node --test apps/admin/contracts/login-preview.test.mjs` from the repository root. Full Next build and browser acceptance remain required.

## A01-02 login transport candidate
Run `node --test apps/admin/contracts/auth-transport.test.mjs`. The mounted POST `/api/admin/v1/auth` intentionally returns 503; there is no production identity, quota, session issue or revoke adapter. The browser preview does not call this route. See `docs/admin-console/ADMIN_A01_AUTH_TRANSPORT.md` for required durable quota and session/audit gates. Run complete CI and Standalone smoke before acceptance.

## A01-02 persistent quota rehearsal (local candidate)

After applying the login-preview and auth-transport slices, run
`node --test apps/admin/contracts/auth-quota.test.mjs` for the quota contract.
The disposable PostgreSQL 17 workflow includes `auth-quota-fixture.sql` and
`auth-quota.integration.mjs` after the existing storage tests. Do not run those
fixture scripts against hosted Supabase. See
`docs/admin-console/ADMIN_A01_AUTH_QUOTA.md` for evidence and remaining gates.
The production auth route still returns 503; no quota or provider adapter has
been enabled in its runtime wiring.

## A01-02/03 persistent RBAC rehearsal

Run `node --test apps/admin/contracts/rbac-reader.test.mjs`. The disposable
PostgreSQL 17 job applies `admin-rbac-fixture.sql` and runs
`admin-rbac.integration.mjs` after the existing quota test. It uses synthetic
identities and a read-only role, not a production migration or runtime adapter.
See `docs/admin-console/ADMIN_A01_PERSISTENT_RBAC.md`. Real provider/session
verification, authorization of session issue, durable audit, and hosted
acceptance remain gated. The auth and overview runtime wiring stays disabled.

## Fifth local slice — managed session lifecycle rehearsal
See `docs/admin-console/ADMIN_A01_SESSION_LIFECYCLE.md`. The new PostgreSQL
fixture runs after existing RBAC tests and is never mounted in the deployed
runtime. Mapped session issue, revoke and session audit are one transaction;
provider checks remain injected synthetic ports. Run
`node --test apps/admin/contracts/session-lifecycle.test.mjs` for the local
contract. PostgreSQL 17, full build and hosted tests remain required.
