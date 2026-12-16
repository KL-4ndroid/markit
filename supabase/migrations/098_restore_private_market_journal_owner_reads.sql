-- Journal ownership does not depend on paid access to the markets base table.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER POLICY market_journals_owner_read ON public.market_journals
USING (
  market_journals.owner_id = auth.uid()
  AND EXISTS (
    SELECT 1
    FROM public.staff_accessible_markets AS m
    WHERE m.id = market_journals.market_id
      AND m.owner_id = auth.uid()
      AND m.access_type = 'owner'
      AND NOT COALESCE(m.is_deleted, false)
  )
);

COMMIT;
