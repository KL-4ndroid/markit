# A01-02/03 — persistent RBAC rehearsal (fourth local slice)

Status: Implemented / local contract testing passed; real PostgreSQL 17 and
complete build CI pending. This patch descends the three local login slices
based on PR #18 `f1e2e314598d3c13f2caabba40a4902f956f4f8b`. It does not push,
merge, deploy, connect to Supabase or grant any real administrator access.
Owner-approved topology and cost boundary still apply. Codex's verified
three-document handoff (`f9f0f83`) is separate and is not included here.

## Storage and policy

- `admin_identity_links` binds a distinct platform principal UUID to one
  provider user UUID. A valid provider identity alone conveys no role. The link
  is not a product membership and is not read from caller metadata.
- `admin_role_capabilities` seeds exactly the existing seven roles / fourteen
  read capabilities (21 permitted role/capability/scope triples). A test
  compares every role × capability × scope kind against the canonical policy.
- `admin_role_assignments` records each assignment instance and its revocation.
  Partial uniqueness prevents two current assignments of the same role.
- `admin_scope_grants` binds a grant to the specific assignment and catalog
  tuple. Platform grants have an empty scope id; account/owner/ticket grants
  have a finite exact id. No wildcard, mutation, export or raw product-data
  grant. Revoked grants and revoked assignment instances are excluded from
  the query. Assigning a new instance does not resurrect the old grants.
- All four tables have RLS, the dedicated `fixture_rbac_reader` is NOLOGIN
  and read-only, and fixture product, pending, session and quota roles cannot
  read them. The reader has no pending-token/credential or quota access. It
  can read fixture principal and session rows required to resolve the snapshot.
  Its broad internal SELECT grants are rehearsal privileges, not a reviewed
  production least-privilege API. Owner writes in tests are synthetic only.

## Reader and boundaries

`createFixtureRbacReader` accepts a trusted role-bound query port and clock.
The caller must obtain a **fresh independently verified** provider identity
from the server for each resolution; no browser claims or caller roles are
accepted as proof. The reader itself does not contact Supabase Auth. It checks
AAL2, verified TOTP, valid opaque handle, provider subject and session, current
principal/link state and local admin-session timing. One SQL statement uses a
hash of the handle, subject UUID, provider session UUID and provider expiry;
only the existing policy snapshot is projected to the trusted caller. It reads
roles and grants in the same database snapshot. Fail closed for malformed,
empty, ambiguous, invalid, expired, stale or unavailable results. There is no
cross-request cache. The existing read-policy evaluator is reused unchanged;
its local Git blob SHA matches the exact remote baseline.

A committed revocation must affect subsequent current queries across pools.
This does not guarantee atomic authorization and business disclosure: a revoke
can occur after the final query. The integration test uses the existing
`createReadBoundary` double resolution to reject a revocation during the
synthetic overview read, but production needs a reviewed same-session and
transaction/locking policy for disclosure and audit. The reader does not
renew/touch idle sessions. The old fixture issuer assumes principal UUID
matches provider UUID; the new mapping intentionally separates these and the
integration test seeds synthetic sessions as the fixture owner. Next slice
must implement compatible mapped issuance, live provider checks, audit and
revocation together. Principal reactivation must not revive old production
sessions; permanent revocation and session lifecycle still require a reviewed
write path. No admin-grant management route is provided.

## Verification and delivery

- Node 22.16.0 local contract tests: 45 RBAC cases, 113 total across the four
  new local slices; all passed. Includes 392 catalog comparison combinations,
  same-session identity binding, exact scopes, role/grant absence, tampered
  shapes, stale/expired state, fresh lookup and unavailable database.
- Isolation scanner self-test passed. Syntax checks for the PostgreSQL
  integration and Standalone smoke passed.
- CI definition appends actual PostgreSQL 17 SQL and two-pool integration after
  quota rehearsal: RLS and role isolation, constraint negatives, identity
  separation, revocation visibility, role reassignment and overview denial
  after a mid-read revoke. Local container has no PostgreSQL server/Docker;
  these actual DB tests have not run. Existing runtime auth/overview remain
  disabled. Full Node 24/Web/mobile/Admin build and hosted browser/Preview
  remain pending. Standalone exclusion list includes all new fixture sources.
- Local source reconstruction only (not a full repository build). Patch apply
  checks must be repeated on the full exact repository before review. Use the
  standalone fourth slice after the earlier three, OR the four-slice cumulative
  patch against the original remote source. Do not apply both. Apply the Codex
  governance handoff separately. Recheck remote head and existing product
  deployment triggers before pushing any branch. No Vercel upgrade/fee/deploy.

## Remaining gates

A00-04 and A00-08 remain open; A00-07 protection is verified by Codex. A01-02,
03 and 04 remain in progress. Before production: prove actual mapped session
issuance and current grants, live Auth/TOTP/session rechecks, non-resurrection
on principal disable, same-session reread, atomic session/audit, durable
revocation and logout despite ingress quota exhaustion, provider-side staging,
reviewed production role isolation, secure secret/key management and hosted
release gates. Use reviewed forward SQL only after release acceptance; do not
execute these fixtures against Supabase or use any existing live credential.
