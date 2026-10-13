begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(70);

select results_eq(
  $$select relrowsecurity
    from pg_class
    where oid = 'public.leave_requests_archived_20260503'::regclass$$,
  array[true],
  'archived leave requests keep RLS enabled'
);

select ok(
  (select reloptions @> array['security_invoker=true']
   from pg_class where oid = 'public.v_rider_daily_platform_orders'::regclass),
  'daily platform rider view uses security_invoker'
);
select ok(
  (select reloptions @> array['security_invoker=true']
   from pg_class where oid = 'public.v_rider_daily_performance'::regclass),
  'daily rider view uses security_invoker'
);
select ok(
  (select reloptions @> array['security_invoker=true']
   from pg_class where oid = 'public.v_rider_monthly_performance'::regclass),
  'monthly rider view uses security_invoker'
);

select ok(not (select prosecdef from pg_proc where oid = 'public.calculate_employee_salary(uuid,text,text,numeric,text)'::regprocedure), 'calculate_employee_salary is SECURITY INVOKER');
select ok(not (select prosecdef from pg_proc where oid = 'public.calculate_order_salary_for_app(uuid,integer,integer,uuid[],boolean)'::regprocedure), 'calculate_order_salary_for_app is SECURITY INVOKER');
select ok(not (select prosecdef from pg_proc where oid = 'public.calculate_salary(uuid,text,text,numeric,text)'::regprocedure), 'calculate_salary is SECURITY INVOKER');
select ok(not (select prosecdef from pg_proc where oid = 'public.capture_salary_month_snapshot(text)'::regprocedure), 'capture_salary_month_snapshot is SECURITY INVOKER');
select ok(not (select prosecdef from pg_proc where oid = 'public.check_employee_operational_records(uuid)'::regprocedure), 'check_employee_operational_records is SECURITY INVOKER');
select ok(not (select prosecdef from pg_proc where oid = 'public.check_in(uuid,timestamp with time zone)'::regprocedure), 'check_in is SECURITY INVOKER');
select ok((select prosecdef from pg_proc where oid = 'public.check_out(uuid,timestamp with time zone)'::regprocedure), 'check_out is SECURITY DEFINER');
select ok(not (select prosecdef from pg_proc where oid = 'public.dashboard_overview_rpc(integer,integer,date)'::regprocedure), 'dashboard_overview_rpc integer signature is SECURITY INVOKER');
select ok(not (select prosecdef from pg_proc where oid = 'public.dashboard_overview_rpc(text,date)'::regprocedure), 'dashboard_overview_rpc text/date signature is SECURITY INVOKER');
select ok(not (select prosecdef from pg_proc where oid = 'public.dashboard_overview_rpc(text,integer,integer,date)'::regprocedure), 'dashboard_overview_rpc text/integer signature is SECURITY INVOKER');
select ok(not (select prosecdef from pg_proc where oid = 'public.dashboard_overview_rpc(text,text,date)'::regprocedure), 'dashboard_overview_rpc text/text signature is SECURITY INVOKER');
select ok((select prosecdef from pg_proc where oid = 'public.enforce_rate_limit(text,integer,integer)'::regprocedure), 'enforce_rate_limit is SECURITY DEFINER');
select ok(not (select prosecdef from pg_proc where oid = 'public.is_salary_month_visible_employee(uuid,text,text,text,text)'::regprocedure), 'is_salary_month_visible_employee is SECURITY INVOKER');

select is(exists (select 1 from pg_trigger where tgrelid = 'public.advances'::regclass and tgname = 'audit_advances' and not tgisinternal), to_regprocedure('private.redact_activity_payload(jsonb)') is not null, 'advances audit hook matches the applied business-audit state');
select ok(not exists (select 1 from pg_trigger where tgrelid = 'public.advances'::regclass and tgname = 'trg_advances_admin_log' and not tgisinternal), 'obsolete trg_advances_admin_log trigger is absent');
select ok(exists (select 1 from pg_trigger where tgrelid = 'public.telegram_rider_requests'::regclass and tgname = 'telegram_rider_requests_updated_at' and not tgisinternal), 'telegram timestamp trigger is retained');

select ok(to_regnamespace('app_archive') is not null, 'archive schema exists');
select ok(to_regclass('app_archive.maintenance_logs_pre_fleet_20260328') is not null, 'pre-fleet maintenance archive exists');
select is(
  (select atttypid::regtype::text
   from pg_attribute
   where attrelid = 'app_archive.maintenance_logs_pre_fleet_20260328'::regclass
     and attname = 'type'),
  'text',
  'pre-fleet maintenance archive preserves the final LIKE-derived text type'
);
select is(
  (select attcollation::regcollation::text
   from pg_attribute
   where attrelid = 'app_archive.maintenance_logs_pre_fleet_20260328'::regclass
     and attname = 'type'),
  '"default"',
  'pre-fleet maintenance archive preserves the LIKE-derived default collation'
);
select is(
  (select pg_get_expr(attr_default.adbin, attr_default.adrelid)
   from pg_attrdef AS attr_default
   join pg_attribute AS attribute
     on attribute.attrelid = attr_default.adrelid
    and attribute.attnum = attr_default.adnum
   where attr_default.adrelid = 'app_archive.maintenance_logs_pre_fleet_20260328'::regclass
     and attribute.attname = 'type'),
  '''routine''::maintenance_type',
  'pre-fleet maintenance archive preserves its LIKE-derived enum default expression'
);
select ok(
  not (select attnotnull
       from pg_attribute
       where attrelid = 'public.employee_tiers'::regclass
         and attname = 'employee_id'),
  'employee tier templates may remain unassigned'
);
select is(
  (select pg_get_constraintdef(oid, true)
   from pg_constraint
   where conrelid = 'public.daily_shifts'::regclass
     and conname = 'daily_shifts_hours_worked_valid'),
  'CHECK (hours_worked = 1::numeric OR hours_worked = ''-1''::integer::numeric OR hours_worked = ''-2''::integer::numeric OR hours_worked > 0::numeric)',
  'daily shifts accept the migration-proven -1 and -2 sentinel values'
);
select is(
  (select pg_get_constraintdef(oid, true)
   from pg_constraint
   where conrelid = 'public.telegram_rider_requests'::regclass
     and conname = 'telegram_rider_requests_type_check'),
  'CHECK (request_type = ANY (ARRAY[''attendance_correction''::text, ''vehicle_fault''::text, ''iban_update''::text, ''check_in''::text, ''check_out''::text, ''name_change''::text, ''phone_change''::text, ''language_change''::text, ''document_update_id''::text, ''document_update_iqama''::text, ''document_update_license''::text, ''document_update_personal''::text]))',
  'Telegram rider requests retain the final request-type set'
);
select ok(
  (select pg_get_constraintdef(oid, true)
   from pg_constraint
   where conrelid = 'public.telegram_rider_requests'::regclass
     and conname = 'telegram_rider_requests_shape_check')
    like '%request_type = ''iban_update''::text%char_length(btrim(new_iban)) = 24%',
  'Telegram IBAN requests retain the final shape invariant'
);
select ok(
  exists (
    select 1
    from pg_constraint
    where conrelid = 'public.salary_slip_templates'::regclass
      and conname = 'salary_slip_templates_created_by_fkey'
      and pg_get_constraintdef(oid, true) = 'FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL'
  ),
  'salary slip template creator keeps the observed nullable profile reference'
);
select ok(
  to_regclass('public.idx_salary_slip_templates_created_by') is not null,
  'salary slip template creator index is present'
);
select ok(
  exists (
    select 1
    from pg_attribute
    where attrelid = 'public.app_targets'::regclass
      and attname = 'employee_target_orders'
      and atttypid = 'integer'::regtype
      and not attnotnull
  ),
  'app targets expose the nullable employee target used by notification migrations'
);
select ok(
  (select prosrc like '%target.employee_target_orders AS target_orders%'
          and prosrc like '%COALESCE(target.employee_target_orders, 0)%'
          and prosrc not like '%target.target_orders%'
   from pg_proc
   where oid = 'public.rider_daily_notification_rows(text,date,uuid[])'::regprocedure),
  'rider notification rows use the final employee-specific app target'
);
select ok(to_regclass('public.supervisor_targets') is null, 'obsolete supervisor_targets table is absent');
select ok(
  to_regprocedure('public.advance_in_my_company(uuid)') is null
    and to_regprocedure('private.advance_in_my_company(uuid)') is not null,
  'advance ownership helper remains private after the hardening migration'
);
select ok(
  to_regprocedure('public.log_admin_action_cud()') is null,
  'removed admin-log trigger function is absent from the final baseline'
);
select is(
  (select count(*)::integer
   from pg_policy
   where polrelid = 'storage.objects'::regclass
     and polname = any(array[
       'unified_select_policy', 'unified_insert_policy',
       'unified_update_policy', 'unified_delete_policy',
       'Authenticated users can upload vehicle documents',
       'Authenticated users can update their vehicle documents',
       'Authenticated users can delete vehicle documents',
       'Authenticated users can view vehicle document files',
       'Authenticated users can upload advance attachments',
       'Authenticated users can update their advance attachments',
       'Authenticated users can delete advance attachments',
       'Authenticated users can view advance attachments',
       'Authenticated users can upload invoice attachments',
       'Authenticated users can update invoice attachments',
       'Authenticated users can delete invoice attachments',
       'Authenticated users can view invoice attachments'
     ])),
  16,
  'all migration-proven Wasla storage policies are present'
);

select ok(
  (select relkind = 'v' and reloptions @> array['security_invoker=true']
   from pg_class where oid = 'public.employee_wallet_balances'::regclass),
  'employee wallet balances is a security-invoker view'
);
select ok(
  (select relkind = 'v' and reloptions @> array['security_invoker=true']
   from pg_class where oid = 'public.leave_balances'::regclass),
  'leave balances is a security-invoker view'
);
select ok(
  (select relkind = 'v' and reloptions @> array['security_invoker=true']
   from pg_class where oid = 'public.mv_rider_daily_performance'::regclass),
  'rider daily compatibility relation is a live security-invoker view'
);

select is(
  (select count(*)::integer
   from pg_publication_tables
   where pubname = 'supabase_realtime'
     and schemaname = 'public'
     and tablename = any(array[
       'profiles', 'alerts', 'app_targets', 'apps', 'employees', 'vehicles',
       'salary_records', 'salary_drafts'
     ])),
  8,
  'migration-proven realtime publication membership is restored'
);

select is(
  (select count(*)::integer
   from pg_trigger
   where not tgisinternal
     and tgname = any(array[
       'trg_employee_sponsorship_alerts', 'trg_fill_maintenance_employee',
       'update_maintenance_logs_updated_at', 'trg_update_total_cost',
       'audit_rental_violation_charges', 'audit_telegram_rider_requests',
       'audit_telegram_violation_acknowledgements',
       'trg_leave_requests_reject_overlap', 'require_invoice_for_new_spare_part',
       'prevent_overlapping_employee_vehicle_assignments',
       'prevent_overlapping_rental_vehicle_assignments'
     ])),
  11,
  'migration-proven business and integrity triggers are active'
);
select is(
  exists (
    select 1 from pg_trigger
    where tgrelid = 'public.maintenance_logs'::regclass
      and tgname = 'audit_maintenance_logs'
      and not tgisinternal
  ),
  to_regprocedure('private.redact_activity_payload(jsonb)') is not null,
  'maintenance audit hook matches the applied business-audit state'
);

select ok(
  has_function_privilege('authenticated', 'public.check_out(uuid,timestamp with time zone)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.check_out(uuid,timestamp with time zone)', 'EXECUTE')
    and not has_function_privilege('service_role', 'public.check_out(uuid,timestamp with time zone)', 'EXECUTE'),
  'check_out has its migration-proven EXECUTE ACL'
);
select ok(
  has_function_privilege('service_role', 'public.enforce_rate_limit(text,integer,integer)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.enforce_rate_limit(text,integer,integer)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.enforce_rate_limit(text,integer,integer)', 'EXECUTE'),
  'enforce_rate_limit has its migration-proven EXECUTE ACL'
);
select ok(
  has_function_privilege('authenticated', 'private.approve_salary_records(jsonb)', 'EXECUTE')
    and not has_function_privilege('anon', 'private.approve_salary_records(jsonb)', 'EXECUTE')
    and not has_function_privilege('service_role', 'private.approve_salary_records(jsonb)', 'EXECUTE'),
  'private salary approval keeps its authenticated-only ACL'
);
select ok(
  has_function_privilege('service_role', 'public.calculate_salary_for_month(text,text)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.calculate_salary_for_month(text,text)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.calculate_salary_for_month(text,text)', 'EXECUTE'),
  'salary month calculation keeps its service-role-only ACL'
);
select ok(
  not has_function_privilege('anon', 'public.apply_leave_to_attendance(uuid)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.apply_leave_to_attendance(uuid)', 'EXECUTE')
    and not has_function_privilege('service_role', 'public.apply_leave_to_attendance(uuid)', 'EXECUTE'),
  'internal leave attendance helper is not directly executable by API roles'
);
select is(
  (select count(*)::integer
   from pg_proc
   where oid = any(array[
     'public._const_calc_calculated()'::regprocedure,
     'public._const_calc_method_mixed()'::regprocedure,
     'public._const_calc_method_orders_fallback()'::regprocedure,
     'public._const_calc_method_orders()'::regprocedure,
     'public._const_calc_method_shift_fixed()'::regprocedure,
     'public._const_calc_method_shift_full_month()'::regprocedure,
     'public._const_calc_method_shift()'::regprocedure,
     'public._const_calc_source_v6()'::regprocedure,
     'public._const_calc_source_v7()'::regprocedure,
     'public._const_days_per_month()'::regprocedure,
     'public._const_order_cancelled()'::regprocedure,
     'public._const_payment_bank()'::regprocedure,
     'public._const_payment_cash()'::regprocedure,
     'public._const_tier_fixed()'::regprocedure,
     'public._const_tier_incremental()'::regprocedure,
     'public._const_work_hybrid()'::regprocedure
   ]) and proparallel = 's'),
  16,
  'migration-proven constant functions remain PARALLEL SAFE'
);
select is(
  (select count(*)::integer
   from pg_proc
   where oid = any(array[
     'public.calc_tier_salary(integer,uuid)'::regprocedure,
     'public.check_no_overlap_orders_shifts()'::regprocedure,
     'public.increment_salary_record_version()'::regprocedure,
     'public.is_salary_admin_job_title(text)'::regprocedure,
     'public.update_daily_shifts_updated_at()'::regprocedure,
     'public.update_salary_drafts_updated_at()'::regprocedure,
     'public.update_updated_at_column()'::regprocedure
   ]) and proconfig = array['search_path=public']),
  7,
  'migration-proven routine search paths are explicit'
);

select ok(
  (select pg_get_expr(attr_default.adbin, attr_default.adrelid) = '''مكتملة''::text'
   from pg_attrdef attr_default
   join pg_attribute attribute
     on attribute.attrelid = attr_default.adrelid and attribute.attnum = attr_default.adnum
   where attr_default.adrelid = 'public.maintenance_logs'::regclass
     and attribute.attname = 'status')
  and (select pg_get_constraintdef(constraint_catalog.oid, true) like '%صيانة دورية%'
       from pg_constraint constraint_catalog
       where constraint_catalog.conrelid = 'public.maintenance_logs'::regclass
         and constraint_catalog.conname = 'maintenance_logs_type_check'),
  'maintenance status and type constraints retain intended Arabic values'
);

select ok(
  not exists (
    select 1
    from pg_attrdef attr_default
    join pg_attribute attribute
      on attribute.attrelid = attr_default.adrelid
     and attribute.attnum = attr_default.adnum
    where attr_default.adrelid = 'public.account_assignments'::regclass
      and attribute.attname = 'start_date'
  ),
  'account assignment start date has no default after the first effective CREATE TABLE'
);
select is(
  (select pg_get_expr(attr_default.adbin, attr_default.adrelid)
   from pg_attrdef attr_default
   join pg_attribute attribute
     on attribute.attrelid = attr_default.adrelid
    and attribute.attnum = attr_default.adnum
   where attr_default.adrelid = 'public.profiles'::regclass
     and attribute.attname = 'is_active'),
  'false',
  'new profiles default to inactive after the signup PII hardening migration'
);
select is(
  (select atttypid::regtype::text
   from pg_attribute
   where attrelid = 'public.employees'::regclass and attname = 'city'),
  'text',
  'employee city uses the migration-converted text type'
);
select is(
  (select pg_get_expr(attr_default.adbin, attr_default.adrelid)
   from pg_attrdef attr_default
   join pg_attribute attribute
     on attribute.attrelid = attr_default.adrelid
    and attribute.attnum = attr_default.adnum
   where attr_default.adrelid = 'public.employees'::regclass
     and attribute.attname = 'cities'),
  '''{}''::text[]',
  'employee cities defaults to an empty text array'
);
select ok(
  (select pg_get_constraintdef(oid, true) like '%''ar''::text%''en''::text%'
          and pg_get_constraintdef(oid, true) not like '%''ur''::text%'
   from pg_constraint
   where conrelid = 'public.employees'::regclass
     and conname = 'employees_preferred_language_check'),
  'employee preferred language is restricted to ar and en'
);
select ok(
  exists (
    select 1 from pg_constraint
    where conrelid = 'public.apps'::regclass
      and conname = 'apps_work_type_check'
      and pg_get_constraintdef(oid, true) like '%orders%shift%hybrid%'
  ),
  'apps retain the migration-created work type constraint'
);
select ok(
  exists (
    select 1 from pg_constraint
    where conrelid = 'public.daily_orders'::regclass
      and conname = 'daily_orders_status_check'
      and pg_get_constraintdef(oid, true) like '%draft%confirmed%cancelled%'
  ),
  'daily orders retain the migration-created lifecycle constraint'
);
select ok(
  exists (
    select 1 from pg_constraint
    where conrelid = 'public.external_deductions'::regclass
      and conname = 'external_deductions_payment_status_check'
      and pg_get_constraintdef(oid, true) like '%unpaid%paid%'
  ),
  'external deductions retain the violation payment-state constraint'
);
select ok(
  exists (
    select 1 from pg_constraint
    where conrelid = 'public.salary_records'::regclass
      and conname = 'salary_records_calc_status_check'
      and pg_get_constraintdef(oid, true) like '%calculated%approved%paid%cancelled%'
  ),
  'salary records retain the migration-created calculation lifecycle constraint'
);
select ok(
  (select pg_get_constraintdef(oid, true) like '%per_order_band%'
          and pg_get_constraintdef(oid, true) not like '%_const_tier_%'
   from pg_constraint
   where conrelid = 'public.salary_scheme_tiers'::regclass
     and conname = 'salary_scheme_tiers_tier_type_check'),
  'salary scheme tiers use the last migration literal set including per_order_band'
);
select ok(
  (select attnotnull
   from pg_attribute
   where attrelid = 'public.violation_review_queue'::regclass
     and attname = 'violation_number'),
  'violation review numbers are required'
);
select is(
  (select count(*)::integer
   from pg_attrdef attr_default
   join pg_attribute attribute
     on attribute.attrelid = attr_default.adrelid
    and attribute.attnum = attr_default.adnum
   where attr_default.adrelid = 'public.system_settings'::regclass
     and attribute.attname in ('project_name_ar', 'project_name_en')
     and pg_get_expr(attr_default.adbin, attr_default.adrelid) = '''''::text'),
  2,
  'project-name defaults remain empty client-company placeholders after rebranding'
);
select ok(
  (select pg_get_expr(attr_default.adbin, attr_default.adrelid) like '%المتبقي للوصول للتارجت%'
          and pg_get_expr(attr_default.adbin, attr_default.adrelid) not like '%حسابك اليوم%'
   from pg_attrdef attr_default
   join pg_attribute attribute
     on attribute.attrelid = attr_default.adrelid
    and attribute.attnum = attr_default.adnum
   where attr_default.adrelid = 'public.telegram_settings'::regclass
     and attribute.attname = 'rider_message_template'),
  'Telegram rider-message default uses the final dated wording'
);
select is(
  (select count(*)::integer
   from pg_proc
   where oid = any(array[
     'public._const_calc_method_orders()'::regprocedure,
     'public._const_calc_method_shift()'::regprocedure
   ])
     and regexp_replace(prosrc, '\s+', '', 'g') in (
       'SELECT''orders''::TEXT;',
       'SELECT''shift''::TEXT;'
     )),
  2,
  'calculation-method constants are non-recursive literals'
);
select is(
  (select count(*)::integer
   from pg_proc
   where oid = any(array[
     'public.calculate_employee_salary(uuid,text,text,numeric,text)'::regprocedure,
     'public.calculate_salary_for_employee_month(uuid,text,text,numeric,text)'::regprocedure,
     'public.preview_salary_for_month(text)'::regprocedure,
     'public.preview_salary_for_month_v2(text)'::regprocedure
   ])
     and prosrc not like '%::public.approval_status%'
     and prosrc not like '%::public.installment_status%'),
  4,
  'salary routines preserve their last applied migration bodies without baseline-only enum casts'
);
select ok(
  not (select attnotnull
       from pg_attribute
       where attrelid = 'public.apps'::regclass and attname = 'is_archived'),
  'apps archive flag remains nullable because ADD COLUMN IF NOT EXISTS did not alter it later'
);
select ok(
  not exists (
    select 1 from pg_constraint
    where conrelid = 'public.maintenance_parts'::regclass
      and conname = 'maintenance_parts_quantity_used_check'
  ),
  'untracked Production maintenance quantity constraint is not copied into the baseline'
);
select ok(
  to_regprocedure('public.calculate_salary_for_employee_month(uuid,text)') is not null,
  'the migration-created two-argument salary routine remains in the baseline'
);
select ok(
  (select pg_get_function_arguments(oid) like '%p_payment_method text DEFAULT ''cash''::text%'
   from pg_proc
   where oid = 'public.calculate_salary(uuid,text,text,numeric,text)'::regprocedure),
  'calculate_salary keeps its last migration literal default rather than copying Production'
);

select * from finish();
rollback;
