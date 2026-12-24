CREATE SCHEMA IF NOT EXISTS deletion_engine_private;
CREATE TABLE IF NOT EXISTS deletion_engine_private.frozen(actor_hash text PRIMARY KEY,request_id uuid NOT NULL,purge_after timestamptz NOT NULL DEFAULT (clock_timestamp()+interval '180 days'));
SET LOCAL check_function_bodies=off;
CREATE OR REPLACE FUNCTION deletion_engine_private.worker_matches(actor uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT EXISTS(SELECT 1 FROM public.account_deletion_requests r WHERE r.active_actor_id=actor
  AND r.id::text=current_setting('deletion_engine.request',true) AND r.status='processing'
  AND r.identity_confirmed_at IS NOT NULL AND r.preflight_resolution IS NOT NULL
  AND r.lease_expires_at>clock_timestamp() AND r.lease_expires_at<=clock_timestamp()+interval '5 minutes'
  AND r.lease_token_hash=encode(extensions.digest(current_setting('deletion_engine.lease',true),'sha256'),'hex')
  AND current_setting('deletion_engine.step',true)=(
    SELECT code FROM unnest(CASE r.account_kind WHEN 'owner' THEN ARRAY['access_frozen','staff_access_revoked','object_manifest_built',
      'r2_objects_deleted','r2_absence_verified','billing_identity_detached','operational_data_cleaned','profile_deleted','auth_user_deleted','sessions_revoked']
    ELSE ARRAY['access_frozen','staff_access_revoked','staff_attribution_anonymized','operational_data_cleaned','profile_deleted','auth_user_deleted','sessions_revoked'] END)
      WITH ORDINALITY AS u(code,ord) WHERE NOT EXISTS(SELECT 1 FROM public.account_deletion_cleanup_steps s
        WHERE s.request_id=r.id AND s.step_code=code AND s.status='completed') ORDER BY ord LIMIT 1));
$function$
;
CREATE OR REPLACE FUNCTION deletion_engine_private.identity_allowed(actor uuid, worker boolean DEFAULT true)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT actor IS NULL OR NOT EXISTS(SELECT 1 FROM deletion_engine_private.frozen WHERE actor_hash=encode(extensions.digest(actor::text,'sha256'),'hex'))
   OR (worker AND deletion_engine_private.worker_matches(actor));
$function$
;
CREATE OR REPLACE FUNCTION deletion_engine_private.reference_allowed(kind text, value jsonb, allow_worker boolean DEFAULT true)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_variable
DECLARE id uuid;owner uuid;staff uuid;item jsonb;k text;v jsonb;name text;
BEGIN
 IF value IS NULL OR value='null'::jsonb OR kind='none' THEN RETURN true;END IF;
 IF jsonb_typeof(value)='array' THEN
  FOR item IN SELECT x FROM jsonb_array_elements(value)x LOOP IF NOT deletion_engine_private.reference_allowed(kind,item,allow_worker) THEN RETURN false;END IF;END LOOP;RETURN true;
 END IF;
 IF kind='json' THEN
  IF jsonb_typeof(value)<>'object' THEN RETURN true;END IF;
  FOR k,v IN SELECT * FROM jsonb_each(value) LOOP
   name:=CASE k WHEN 'ownerId' THEN 'identity' WHEN 'owner_id' THEN 'identity'
    WHEN 'marketId' THEN 'market' WHEN 'market_id' THEN 'market' WHEN 'productId' THEN 'product' WHEN 'product_id' THEN 'product'
    WHEN 'venueId' THEN 'venue' WHEN 'venue_id' THEN 'venue' WHEN 'scheduleId' THEN 'schedule' WHEN 'schedule_id' THEN 'schedule'
    WHEN 'journalId' THEN 'journal' WHEN 'templateId' THEN 'template' ELSE 'json' END;
   IF NOT deletion_engine_private.reference_allowed(name,v,allow_worker) THEN RETURN false;END IF;
  END LOOP;RETURN true;
 END IF;
 IF jsonb_typeof(value)<>'string' THEN RETURN true;END IF;
 IF kind='token' THEN
  IF EXISTS(SELECT 1 FROM public.staff_invitations si WHERE si.token=value#>>'{}' AND NOT deletion_engine_private.identity_allowed(si.owner_id)) THEN RETURN false;END IF;
  IF EXISTS(SELECT 1 FROM public.market_invitations i JOIN public.markets m ON m.id=i.market_id WHERE i.code=value#>>'{}' AND NOT deletion_engine_private.identity_allowed(m.owner_id)) THEN RETURN false;END IF;
  RETURN true;
 END IF;
 IF kind='operation' THEN
  RETURN NOT EXISTS(SELECT 1 FROM public.pending_operations p JOIN public.markets m ON m.id=p.market_id WHERE p.operation_id=value#>>'{}'
    AND (NOT deletion_engine_private.identity_allowed(m.owner_id) OR NOT deletion_engine_private.identity_allowed(p.actor_id)));
 END IF;
 IF value#>>'{}' !~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' THEN RETURN true;END IF;
 id:=(value#>>'{}')::uuid;
 CASE kind
  WHEN 'identity' THEN RETURN deletion_engine_private.identity_allowed(id,allow_worker);
  WHEN 'market' THEN SELECT owner_id INTO owner FROM public.markets WHERE markets.id=id;
  WHEN 'product' THEN SELECT owner_id INTO owner FROM public.products WHERE products.id=id;
  WHEN 'event' THEN
    SELECT coalesce(m.owner_id,p.owner_id,e.actor_id) INTO owner FROM public.events e LEFT JOIN public.markets m ON m.id=e.market_id
     LEFT JOIN public.products p ON p.id::text=coalesce(e.payload->>'productId',e.payload->>'product_id') WHERE e.id=id;
  WHEN 'photo' THEN
    SELECT owner_id INTO owner FROM public.sale_photo_evidence WHERE sale_photo_evidence.id=id;
    IF NOT FOUND THEN SELECT owner_id INTO owner FROM public.product_cover_photos WHERE product_cover_photos.id=id;END IF;
  WHEN 'journal' THEN SELECT owner_id INTO owner FROM public.market_journals WHERE market_journals.id=id;
  WHEN 'template' THEN SELECT owner_id INTO owner FROM public.preparation_templates WHERE preparation_templates.id=id;
  WHEN 'venue' THEN SELECT owner_id INTO owner FROM public.venues WHERE venues.id=id;
  WHEN 'schedule' THEN SELECT owner_id INTO owner FROM public.operation_schedules WHERE operation_schedules.id=id;
  WHEN 'relationship' THEN SELECT owner_id,staff_id INTO owner,staff FROM public.staff_relationships WHERE staff_relationships.id=id;
  WHEN 'invitation' THEN SELECT owner_id INTO owner FROM public.staff_invitations WHERE staff_invitations.id=id;
  ELSE RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='deletion_reference_unclassified';
 END CASE;
 RETURN deletion_engine_private.identity_allowed(owner,allow_worker) AND deletion_engine_private.identity_allowed(staff,allow_worker);
END$function$
;
CREATE OR REPLACE FUNCTION deletion_engine_private.rpc_allowed(args jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$DECLARE a jsonb;BEGIN
 IF NOT deletion_engine_private.identity_allowed(auth.uid(),false) THEN RETURN false;END IF;
 FOR a IN SELECT x FROM jsonb_array_elements(args)x LOOP
  IF NOT deletion_engine_private.reference_allowed(a->>'kind',a->'value') THEN RETURN false;END IF;
 END LOOP;RETURN true;
END$function$
;
CREATE OR REPLACE FUNCTION deletion_engine_private.visible_row(r jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_variable
DECLARE owner uuid;id text;BEGIN
 IF NOT deletion_engine_private.identity_allowed(auth.uid(),false) THEN RETURN false;END IF;
 IF r->>'relationship_owner_id' IS NOT NULL THEN owner:=(r->>'relationship_owner_id')::uuid;
 ELSIF r->>'owner_id' IS NOT NULL THEN owner:=(r->>'owner_id')::uuid;
 ELSIF r->>'market_id' IS NOT NULL THEN SELECT owner_id INTO owner FROM public.markets WHERE markets.id=(r->>'market_id')::uuid;
 ELSE
  id:=coalesce(r#>>'{payload,productId}',r#>>'{payload,product_id}');
  SELECT owner_id INTO owner FROM public.products WHERE products.id::text=id;
  IF owner IS NULL AND r->>'actor_id' IS NOT NULL THEN owner:=(r->>'actor_id')::uuid;END IF;
 END IF;
 RETURN deletion_engine_private.identity_allowed(owner,false);
END$function$
;
CREATE OR REPLACE FUNCTION public.subscription_read_paid(p_owner uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
#variable_conflict use_column
BEGIN
IF NOT deletion_engine_private.rpc_allowed(jsonb_build_array(jsonb_build_object('kind','identity','value',to_jsonb("p_owner")))) THEN RETURN false;END IF;
RETURN (SELECT auth.uid() IS NOT NULL AND (p_owner=auth.uid() OR (
  public.has_authoritative_team_entitlement(p_owner) AND EXISTS(SELECT 1 FROM public.staff_relationships sr
   WHERE sr.owner_id=p_owner AND sr.staff_id=auth.uid() AND sr.status='active' AND sr.permissions->>'can_view'='true')))
 AND (NOT public.subscription_read_guard_active(p_owner)
  OR public.subscription_effective_plan(p_owner) IN ('pro','team')));
END;
$function$
;
SET LOCAL check_function_bodies=on;
