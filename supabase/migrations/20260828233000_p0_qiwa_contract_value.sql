begin;

alter table public.employees
  add column if not exists qiwa_contract_value numeric(12,2);

alter table public.employees
  drop constraint if exists employees_qiwa_contract_value_nonnegative;

alter table public.employees
  add constraint employees_qiwa_contract_value_nonnegative
  check (
    qiwa_contract_value is null
    or (
      qiwa_contract_value >= 0
      and qiwa_contract_value < 'Infinity'::numeric
    )
  );

comment on column public.employees.qiwa_contract_value is
  'Qiwa employment-contract value supplied by the employer. Kept separate from payroll and WPS fields until an authoritative field mapping is documented.';

notify pgrst, 'reload schema';

commit;
