begin;

-- Additive migration: authoritative Qiwa contractual wage components.
-- These sit alongside employees.qiwa_contract_value (the total/reference), and
-- map to the official Saudi Wage Protection (WPS/Mudad) record fields:
--   qiwa_basic_salary          -> BAS-MOL  (Basic Salary)
--   qiwa_housing_allowance     -> HALI-MOL (Housing Allowance)
--   qiwa_transport_allowance   -> part of OEA-MOL (Other entitlements)
--   qiwa_other_cash_allowances -> part of OEA-MOL (Other entitlements)
-- NULL = unknown (do NOT backfill / do NOT treat as zero). Zero is a valid value.

alter table public.employees
  add column if not exists qiwa_basic_salary numeric(12,2),
  add column if not exists qiwa_housing_allowance numeric(12,2),
  add column if not exists qiwa_transport_allowance numeric(12,2),
  add column if not exists qiwa_other_cash_allowances numeric(12,2);

alter table public.employees
  drop constraint if exists employees_qiwa_basic_salary_nonnegative;
alter table public.employees
  add constraint employees_qiwa_basic_salary_nonnegative
  check (
    qiwa_basic_salary is null
    or (qiwa_basic_salary >= 0 and qiwa_basic_salary < 'Infinity'::numeric)
  );

alter table public.employees
  drop constraint if exists employees_qiwa_housing_allowance_nonnegative;
alter table public.employees
  add constraint employees_qiwa_housing_allowance_nonnegative
  check (
    qiwa_housing_allowance is null
    or (qiwa_housing_allowance >= 0 and qiwa_housing_allowance < 'Infinity'::numeric)
  );

alter table public.employees
  drop constraint if exists employees_qiwa_transport_allowance_nonnegative;
alter table public.employees
  add constraint employees_qiwa_transport_allowance_nonnegative
  check (
    qiwa_transport_allowance is null
    or (qiwa_transport_allowance >= 0 and qiwa_transport_allowance < 'Infinity'::numeric)
  );

alter table public.employees
  drop constraint if exists employees_qiwa_other_cash_allowances_nonnegative;
alter table public.employees
  add constraint employees_qiwa_other_cash_allowances_nonnegative
  check (
    qiwa_other_cash_allowances is null
    or (qiwa_other_cash_allowances >= 0 and qiwa_other_cash_allowances < 'Infinity'::numeric)
  );

comment on column public.employees.qiwa_basic_salary is
  'Qiwa contractual basic wage (WPS BAS-MOL source). Nullable; NULL = unknown, not zero.';
comment on column public.employees.qiwa_housing_allowance is
  'Qiwa contractual housing allowance (WPS HALI-MOL source). Nullable; NULL = unknown, not zero.';
comment on column public.employees.qiwa_transport_allowance is
  'Qiwa contractual transport allowance (contributes to WPS OEA-MOL). Nullable; NULL = unknown, not zero.';
comment on column public.employees.qiwa_other_cash_allowances is
  'Qiwa contractual other cash allowances (contributes to WPS OEA-MOL). Nullable; NULL = unknown, not zero.';

notify pgrst, 'reload schema';

commit;
