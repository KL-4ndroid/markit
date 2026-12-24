# RCA06 production dependency evidence — 2026-12-23
Read-only catalog inspection, no production DDL/DML.
## Direct edges
pg_depend joined pg_rewrite for owner_accessible_events: events(id,type,payload,actor_id,market_id,timestamp,metadata,sync_status,created_at); markets(id,owner_id); products(id,owner_id); auth.uid(), deletion_engine_private.visible_row(jsonb), subscription_foundation_event(text), subscription_free_payload(jsonb), subscription_read_paid(uuid). Internal self edge.
Reverse pg_depend on view OID: internal _RETURN rule and composite type only. pg_proc.prosrc ILIKE '%owner_accessible_events%' in public and deletion_engine_private, functions/procedures: zero.
## Write paths
pg_trigger noninternal on events (11), markets (8), products (3): zero direct view references in trigger function prosrc.
events: a00_event_actor_authorization, deletion_engine_write_fence, subscription_event_write, trigger_guard_recurring_operations_event, trigger_update_market_operation_session_read_model, trigger_update_market_read_model, trigger_update_product_read_model, trigger_update_recurring_operations_read_model, zz_project_market_payment_deadline_event, zz_project_market_region_event, zz_project_market_registration_conditions.
markets: deletion_engine_write_fence, guard_market_payment_deadline_change, guard_market_region_change, subscription_market_summary, trigger_auto_add_staff_to_new_market, trigger_guard_cash_schedule_snapshot, trigger_guard_journal_schedule_snapshot, update_markets_updated_at.
products: deletion_engine_write_fence, subscription_row_write, update_products_updated_at.
Application read: owner-pull-service -> view -> canonicalization/replay. Write: recordEvent -> local event -> pushEvents -> events -> triggers. Product deletion hook emits product_deleted; local handler soft deletes; retained product remains joinable, physical removal hides product-scoped history. S09 verified isolated projection states, not full account deletion worker.
## Limits and evidence
Catalog edges do not prove absence of dynamic SQL or indirect calls. Full transitive function graph and worker execution remain unverified. Stage1 #89 B02, S01-S10, A and B passed; C failed solely on observed new event marketId alias. Added installed-cold control requiring exact expected alias and strict restored equality, not a blanket normalization. Latest CI pending. NO-GO until gates and remaining review complete.
