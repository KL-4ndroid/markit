-- Restore the SELECT predicate from migration 076. Apply only after reviewing
-- the impact on free owners. This does not change journal rows.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER POLICY market_journals_owner_read ON public.market_journals
USING (
  market_journals.owner_id = auth.uid()
  AND EXISTS (
    SELECT 1
    FROM public.markets AS m
    WHERE m.id = market_journals.market_id
      AND m.owner_id = auth.uid()
      AND NOT COALESCE(m.is_deleted, false)
  )
);

COMMIT;
