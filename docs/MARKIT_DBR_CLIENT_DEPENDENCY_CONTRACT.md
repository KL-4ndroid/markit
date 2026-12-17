# DBR client dependency contract — Rev.001
Source reviewed at 8760fae2f9160935645f51b0b039fb991a4d76ef. Scope is known application callers, not exhaustive dynamic or third-party references.
| Source | Contract to preserve |
|---|---|
| lib/sync/owner-pull-service.ts:59 | owner_accessible_events select *, order created_at then id, range pagination; incremental gte created_at inclusive. Preserve exact rows/types/masks, stable ordering and timestamp precision. |
| lib/sync/owner-market-hydration-service.ts:53 | owner_accessible_markets select * with in(id, ids); missing and failed are distinct. Do not advance a cursor over an unproven missing row. |
| lib/supabase/markets.ts:29,50,91,124,145 | staff_accessible_markets select *, id filter, created_at/start_date sort, owner/staff access_type filter. Preserve original 49-column contract, owner/staff branching, masks and permissions. |
| lib/sync/staff-pull-service.ts:30–66 | Staff markets/products/events select *; events ordered timestamp. Preserve role/brand separation. |
| lib/supabase/staff-typed-client.ts; types/staff.ts; lib/permissions/PermissionGate.ts | Typed staff client restricts base table access; staff market shape/permissions and rental fields feed client decisions. Do not change authority into client-only checks. |
| live E20 | market_journals_owner_read directly depends on staff_accessible_markets; retain owner branch and visible_row, no DROP CASCADE. |

Default-branch search is not an exhaustive branch search; all above sources fetched at pinned HEAD. Static dependency metadata cannot exclude dynamic SQL, external clients or cached old PWA. CORE-03/04/07 and HTTP/device tests remain required.

## Rev.002 / A-009 hosted metadata extension
Read-only scan of pg_proc.prosrc for the three exact view names across all non-system function/procedure schemas: 332 routines, 13 schemas, zero literal references. Bounded recursive pg_depend inbound traversal (limit depth 6, cycle protection; skip view self rewrite) returned max depth 2, only three generated composite types, three arrays, and market_journals_owner_read policy. Reproduction: filter pg_proc.prokind IN ('f','p'), exclude pg_catalog/information_schema/pg_toast, compare position(lower-case target name in lower(prosrc)); walk reverse pg_depend from target pg_class OIDs by classid/objid. No raw source or operational rows exported. Dynamic SQL, external callers and old PWA are still not proven absent. E28.
