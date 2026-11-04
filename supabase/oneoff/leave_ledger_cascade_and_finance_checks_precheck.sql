-- READ-ONLY precheck for 20261104160000_leave_ledger_cascade_and_finance_checks.sql.
begin read only;

-- 1) Existing rows that violate the new CHECKs (they stay, but cannot be edited
--    until corrected; VALIDATE CONSTRAINT would fail while they exist). Expect 0 rows each.
select 'advances' as t, id, employee_id, amount, monthly_amount, total_installments
from public.advances where amount <= 0 or monthly_amount <= 0 or total_installments < 1;
select 'external_deductions' as t, id, employee_id, amount
from public.external_deductions where amount < 0;
select 'employee_wallet_transactions' as t, id, employee_id, amount
from public.employee_wallet_transactions where amount < 0;

-- 2) Constraint names must not exist yet. Expect 0 rows.
select conname from pg_constraint
where conname in ('advances_amount_positive', 'advances_monthly_amount_positive',
                  'advances_installments_positive', 'external_deductions_amount_nonnegative',
                  'employee_wallet_transactions_amount_nonnegative');

rollback;
