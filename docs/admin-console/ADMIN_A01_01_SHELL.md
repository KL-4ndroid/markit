# A01-01 — synthetic-only shell candidate
Status: Testing. Parent 2354716421a7cbf6aa1472247dd6a7f096e5ab39. User continuation authorizes isolated UI work under existing master plan; V0.0 live exit remains open. No provider configuration, production data, auth, admin database, or mutation.
## Scope
- Traditional Chinese unavailable public landing, 14-module static design shell with honest unknown values, responsive CSS, skip link and focus treatment.
- Development-only /design-preview, production returns 404 regardless of query or fabricated role inputs. No mock administrator, sign-in, real private nav, DB, browser storage or API capability. Existing harmless isolation probe retained.
- Existing root shared lockfile, app-local Webpack and root Web/mobile outputs unchanged. Extend marker/route scanner to detect design-preview leak. CI starts built admin on loopback with minimal environment and checks root, preview, probe and missing private API.
- No actual browser visual/keyboard or native device tests yet. Local design must be reviewed before UI acceptance. No remote deployment or production activation. Next actions: verify exact CI, review local visual design, resolve A00-04/07/08 for real runtime.
