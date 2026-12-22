DO $$
DECLARE
  v_def text;
BEGIN
  v_def := pg_get_functiondef('public.claim_product_cover_photo_upload(uuid,uuid,uuid,bigint,integer,bigint,boolean)'::regprocedure);
  v_def := replace(v_def, 'p_max_account_bytes bigint, p_require_entitlement boolean', 'p_max_account_bytes bigint');
  v_def := replace(v_def, 'IF p_require_entitlement AND NOT EXISTS (', 'IF NOT EXISTS (');
  EXECUTE v_def;
  v_def := pg_get_functiondef('public.finalize_product_cover_photo_upload(uuid,uuid,uuid,bigint,text,text,text,text,text,text,integer,integer,integer,integer,boolean)'::regprocedure);
  v_def := replace(v_def, 'p_height integer, p_require_entitlement boolean', 'p_height integer');
  v_def := replace(v_def, 'IF p_require_entitlement AND NOT EXISTS (', 'IF NOT EXISTS (');
  EXECUTE v_def;
END $$;
REVOKE ALL ON FUNCTION public.claim_product_cover_photo_upload(uuid,uuid,uuid,bigint,integer,bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_product_cover_photo_upload(uuid,uuid,uuid,bigint,integer,bigint) TO service_role;
REVOKE ALL ON FUNCTION public.finalize_product_cover_photo_upload(uuid,uuid,uuid,bigint,text,text,text,text,text,text,integer,integer,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_product_cover_photo_upload(uuid,uuid,uuid,bigint,text,text,text,text,text,text,integer,integer,integer,integer) TO service_role;
