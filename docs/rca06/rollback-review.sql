-- RCA06 rollback candidate; review only, no production execution authorized.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = public, pg_catalog;
DO $guard$
DECLARE actual text; cols text; r record;
BEGIN
 SELECT pg_get_viewdef('public.owner_accessible_events'::regclass,true) INTO actual;
 EXECUTE 'CREATE TEMP VIEW rca06_expected AS ' || $expected$ SELECT id,
    type,
    payload,
    actor_id,
    market_id,
    "timestamp",
    metadata,
    sync_status,
    created_at
   FROM ( SELECT e.id,
            e.type,
                CASE
                    WHEN (SELECT public.subscription_read_paid(auth.uid())) THEN e.payload
                    ELSE subscription_free_payload(e.payload)
                END AS payload,
            e.actor_id,
            e.market_id,
            e."timestamp",
                CASE
                    WHEN (SELECT public.subscription_read_paid(auth.uid())) THEN e.metadata
                    ELSE NULL::jsonb
                END AS metadata,
            e.sync_status,
            e.created_at
           FROM events e
             LEFT JOIN markets m ON m.id = e.market_id
             LEFT JOIN products p ON e.market_id IS NULL AND (e.type = ANY (ARRAY['product_created'::text, 'product_updated'::text, 'product_deleted'::text])) AND p.id::text = COALESCE(e.payload ->> 'productId'::text, e.payload ->> 'product_id'::text)
          WHERE (m.owner_id = auth.uid() OR e.market_id IS NULL AND
                CASE
                    WHEN e.type = ANY (ARRAY['product_created'::text, 'product_updated'::text, 'product_deleted'::text]) THEN p.owner_id = auth.uid()
                    ELSE e.actor_id = auth.uid()
                END) AND ((SELECT public.subscription_read_paid(auth.uid())) OR subscription_foundation_event(e.type))) visible
  WHERE deletion_engine_private.visible_row(to_jsonb(visible.*));$expected$;
 IF actual IS DISTINCT FROM pg_get_viewdef('pg_temp.rca06_expected'::regclass,true) THEN RAISE EXCEPTION 'RCA06 rollback baseline mismatch'; END IF;
 DROP VIEW pg_temp.rca06_expected;
 SELECT relacl::text AS acl,reloptions,pg_get_userbyid(relowner) AS owner INTO r FROM pg_class WHERE oid='public.owner_accessible_events'::regclass;
 IF r.acl IS DISTINCT FROM '{postgres=arwdDxtm/postgres,authenticated=arwdxtm/postgres,service_role=arwdxtm/postgres}' OR r.owner IS DISTINCT FROM 'postgres' OR r.reloptions IS DISTINCT FROM ARRAY['security_barrier=true'] THEN RAISE EXCEPTION 'RCA06 security contract mismatch'; END IF;
 SELECT string_agg(attname||':'||format_type(atttypid,atttypmod),',' ORDER BY attnum) INTO cols FROM pg_attribute WHERE attrelid='public.owner_accessible_events'::regclass AND attnum>0 AND NOT attisdropped;
 IF cols IS DISTINCT FROM 'id:uuid,type:text,payload:jsonb,actor_id:uuid,market_id:uuid,timestamp:timestamp with time zone,metadata:jsonb,sync_status:sync_status,created_at:timestamp with time zone' THEN RAISE EXCEPTION 'RCA06 column mismatch: %', cols; END IF;
END $guard$;
CREATE OR REPLACE VIEW public.owner_accessible_events WITH (security_barrier=true) AS  SELECT id,
    type,
    payload,
    actor_id,
    market_id,
    "timestamp",
    metadata,
    sync_status,
    created_at
   FROM ( SELECT e.id,
            e.type,
                CASE
                    WHEN subscription_read_paid(auth.uid()) THEN e.payload
                    ELSE subscription_free_payload(e.payload)
                END AS payload,
            e.actor_id,
            e.market_id,
            e."timestamp",
                CASE
                    WHEN subscription_read_paid(auth.uid()) THEN e.metadata
                    ELSE NULL::jsonb
                END AS metadata,
            e.sync_status,
            e.created_at
           FROM events e
             LEFT JOIN markets m ON m.id = e.market_id
             LEFT JOIN products p ON e.market_id IS NULL AND (e.type = ANY (ARRAY['product_created'::text, 'product_updated'::text, 'product_deleted'::text])) AND p.id::text = COALESCE(e.payload ->> 'productId'::text, e.payload ->> 'product_id'::text)
          WHERE (m.owner_id = auth.uid() OR e.market_id IS NULL AND
                CASE
                    WHEN e.type = ANY (ARRAY['product_created'::text, 'product_updated'::text, 'product_deleted'::text]) THEN p.owner_id = auth.uid()
                    ELSE e.actor_id = auth.uid()
                END) AND (subscription_read_paid(auth.uid()) OR subscription_foundation_event(e.type))) visible
  WHERE deletion_engine_private.visible_row(to_jsonb(visible.*));
COMMIT;
