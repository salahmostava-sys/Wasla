-- Remove the Expenses & Revenue page (/finance) and its Treasury tabs.
--
-- The page was the only reader and writer of finance_transactions and the three
-- treasury_* tables, and the only caller of carry_over_finance_expenses() and
-- get_treasury_account_totals() (20261106100200). The frontend module, its
-- services and the Telegram /finance command are removed in the same change, so
-- nothing reads these objects any more.
--
-- DESTRUCTIVE: the tables are dropped with their rows (Production on
-- 2026-11-06: finance_transactions 51, treasury_accounts 6, treasury_categories
-- 9, treasury_transactions 0). Take the deploy backup before applying.
--
-- The 'treasury' permission key only gated the treasury tables, so its rows go.
-- The 'finance' permission key stays: through the 'financials' resource alias it
-- also guards advances, advance_installments, external_deductions, pl_records
-- and advance_import_batches, and locked_months and the advance-attachments
-- bucket check it too. None of those change here.
BEGIN;

DROP FUNCTION public.carry_over_finance_expenses(text, text);
-- A plain LANGUAGE sql body records no dependency on the tables, so it would
-- survive DROP TABLE and fail at call time; drop it explicitly.
DROP FUNCTION public.get_treasury_account_totals();

-- treasury_transactions references the other two treasury tables, so it goes first.
-- Policies, indexes and the updated_at / audit triggers drop with their tables.
DROP TABLE public.treasury_transactions;
DROP TABLE public.treasury_categories;
DROP TABLE public.treasury_accounts;
DROP TABLE public.finance_transactions;

DELETE FROM public.user_permissions WHERE permission_key = 'treasury';
DELETE FROM private.role_permission_templates WHERE permission_key = 'treasury';

COMMIT;
