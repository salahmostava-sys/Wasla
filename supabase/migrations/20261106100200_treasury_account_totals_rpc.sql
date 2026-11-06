-- Performance audit H5: treasury balances were computed by paging the whole
-- treasury_transactions ledger (since the first day) into the browser on three
-- finance tabs. get_treasury_account_totals sums it in the database instead.
--
-- Arithmetic is the client's, row for row (treasuryService.getAccountBalances):
--   income   on account_id                  -> total_in  of account_id
--   expense  on account_id                  -> total_out of account_id
--   transfer from account_id                -> total_out of account_id
--   transfer to transfer_to_account_id      -> total_in  of transfer_to_account_id
-- amount is NUMERIC(12,2) and > 0 (table CHECK), so no sign handling exists and none
-- is added; NUMERIC sums are exact where the browser summed doubles.
-- Accounts with no ledger rows are absent from the result (the client starts every
-- account at zero). Inactive accounts are included; the client only reads the rows
-- of the accounts it lists, so a transfer from an inactive account still credits
-- an active destination, as before.
--
-- SECURITY INVOKER: treasury_transactions RLS applies exactly as for the client read.
-- The client keeps the paging path as a fallback while this function is absent
-- (PGRST202 / 42883).
-- Rollback: DROP FUNCTION IF EXISTS public.get_treasury_account_totals();

CREATE OR REPLACE FUNCTION public.get_treasury_account_totals()
RETURNS TABLE (account_id uuid, total_in numeric, total_out numeric)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
  SELECT
    movement.account_id,
    SUM(movement.amount_in)  AS total_in,
    SUM(movement.amount_out) AS total_out
  FROM (
    SELECT
      t.account_id,
      CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END AS amount_in,
      CASE WHEN t.type IN ('expense', 'transfer') THEN t.amount ELSE 0 END AS amount_out
    FROM public.treasury_transactions AS t
    UNION ALL
    SELECT
      t.transfer_to_account_id,
      t.amount,
      0
    FROM public.treasury_transactions AS t
    WHERE t.type = 'transfer'
      AND t.transfer_to_account_id IS NOT NULL
  ) AS movement
  GROUP BY movement.account_id
  ORDER BY movement.account_id;
$$;

COMMENT ON FUNCTION public.get_treasury_account_totals() IS
'Per-account treasury ledger totals (income + incoming transfers in; expenses + outgoing transfers out). SECURITY INVOKER: treasury_transactions RLS applies.';

REVOKE ALL ON FUNCTION public.get_treasury_account_totals() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_treasury_account_totals() TO authenticated;

NOTIFY pgrst, 'reload schema';
