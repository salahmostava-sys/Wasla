-- READ ONLY production validation after 20260813150000

SELECT 'migration_remote_latest' AS check_name,
       version AS value
FROM supabase_migrations.schema_migrations
ORDER BY version DESC
LIMIT 1;

SELECT 'salah_profile' AS check_name,
       json_build_object(
         'profile_count', (SELECT count(*) FROM public.profiles p WHERE lower(p.email) = lower('Salah@gmail.com')),
         'is_active', (SELECT p.is_active FROM public.profiles p WHERE lower(p.email) = lower('Salah@gmail.com') LIMIT 1),
         'is_super_admin', (SELECT p.is_super_admin FROM public.profiles p WHERE lower(p.email) = lower('Salah@gmail.com') LIMIT 1),
         'id', (SELECT p.id::text FROM public.profiles p WHERE lower(p.email) = lower('Salah@gmail.com') LIMIT 1)
       ) AS value;

SELECT 'salah_is_super_admin_fn' AS check_name,
       private.is_super_admin(
         (SELECT p.id FROM public.profiles p WHERE lower(p.email) = lower('Salah@gmail.com') LIMIT 1)
       ) AS value;

DO $$
DECLARE
  v_salah_id uuid;
  v_result boolean;
BEGIN
  SELECT p.id INTO v_salah_id
  FROM public.profiles p
  WHERE lower(p.email) = lower('Salah@gmail.com')
  LIMIT 1;

  PERFORM set_config('request.jwt.claim.sub', v_salah_id::text, true);
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_salah_id, 'role', 'authenticated')::text,
    true
  );
  EXECUTE 'SET LOCAL role authenticated';
  SELECT public.has_permission('salaries', 'view') INTO v_result;
  RAISE NOTICE 'salah_has_permission_salaries_view=%', v_result;
END $$;

DO $$
DECLARE
  v_user_id uuid;
  v_result boolean;
BEGIN
  SELECT p.id INTO v_user_id
  FROM public.profiles p
  JOIN public.user_roles ur ON ur.user_id = p.id AND ur.role = 'admin'
  WHERE p.is_active = true
    AND coalesce(p.is_super_admin, false) = false
    AND lower(p.email) <> lower('Salah@gmail.com')
  ORDER BY p.email
  LIMIT 1;

  PERFORM set_config('request.jwt.claim.sub', v_user_id::text, true);
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user_id, 'role', 'authenticated')::text,
    true
  );
  EXECUTE 'SET LOCAL role authenticated';
  SELECT public.has_permission('salaries', 'view') INTO v_result;
  RAISE NOTICE 'regular_admin_custom_deny=% user_id=% salaries_can_view=% is_super_admin=%',
    v_result,
    v_user_id,
    (SELECT up.can_view FROM public.user_permissions up WHERE up.user_id = v_user_id AND up.permission_key = 'salaries'),
    (SELECT coalesce(p.is_super_admin, false) FROM public.profiles p WHERE p.id = v_user_id);
END $$;

DO $$
DECLARE
  v_user_id uuid;
  v_result boolean;
BEGIN
  SELECT p.id INTO v_user_id
  FROM public.profiles p
  JOIN public.user_roles ur ON ur.user_id = p.id AND ur.role = 'operations'
  WHERE p.is_active = true
  ORDER BY p.email
  LIMIT 1;

  PERFORM set_config('request.jwt.claim.sub', v_user_id::text, true);
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user_id, 'role', 'authenticated')::text,
    true
  );
  EXECUTE 'SET LOCAL role authenticated';
  SELECT public.has_permission('employees', 'view') INTO v_result;
  RAISE NOTICE 'operations_employees_view=% user_id=% stored=%',
    v_result,
    v_user_id,
    (SELECT up.can_view FROM public.user_permissions up WHERE up.user_id = v_user_id AND up.permission_key = 'employees');

  SELECT public.has_permission('salaries', 'view') INTO v_result;
  RAISE NOTICE 'operations_salaries_view=% stored=%',
    v_result,
    (SELECT up.can_view FROM public.user_permissions up WHERE up.user_id = v_user_id AND up.permission_key = 'salaries');
END $$;

DO $$
DECLARE
  v_user_id uuid;
  v_result boolean;
BEGIN
  SELECT p.id INTO v_user_id
  FROM public.profiles p
  JOIN public.user_permissions up ON up.user_id = p.id AND up.permission_key = 'salaries' AND up.can_view = false
  WHERE p.is_active = true
  ORDER BY p.email
  LIMIT 1;

  PERFORM set_config('request.jwt.claim.sub', v_user_id::text, true);
  PERFORM set_config(
    'request.jwt.claims',
    json_build_object('sub', v_user_id, 'role', 'authenticated')::text,
    true
  );
  EXECUTE 'SET LOCAL role authenticated';
  SELECT public.has_permission('salaries', 'view') INTO v_result;
  RAISE NOTICE 'custom_deny_salaries_view=% user_id=% stored=%',
    v_result,
    v_user_id,
    (SELECT up.can_view FROM public.user_permissions up WHERE up.user_id = v_user_id AND up.permission_key = 'salaries');
END $$;

SELECT 'guard_trigger_present' AS check_name,
       EXISTS (
         SELECT 1
         FROM pg_trigger t
         JOIN pg_class c ON c.oid = t.tgrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public'
           AND c.relname = 'profiles'
           AND NOT t.tgisinternal
           AND t.tgname ILIKE '%super_admin%'
       ) AS value;

SELECT 'guard_function_present' AS check_name,
       EXISTS (
         SELECT 1
         FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public'
           AND p.proname = 'guard_profiles_super_admin'
       ) AS value;

SELECT 'is_super_admin_column_present' AS check_name,
       EXISTS (
         SELECT 1
         FROM information_schema.columns
         WHERE table_schema = 'public'
           AND table_name = 'profiles'
           AND column_name = 'is_super_admin'
       ) AS value;

SELECT 'active_super_admin_count' AS check_name,
       (SELECT count(*) FROM public.profiles WHERE is_active = true AND is_super_admin = true) AS value;

SELECT 'rls_tables_enabled' AS check_name,
       json_agg(table_name ORDER BY table_name) AS value
FROM (
  SELECT c.relname AS table_name
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind = 'r'
    AND c.relname IN (
      'salary_records', 'salary_schemes', 'advances', 'advance_installments',
      'employees', 'attendance', 'daily_orders', 'vehicles', 'maintenance_logs',
      'system_settings', 'user_permissions'
    )
    AND c.relrowsecurity = true
) t;

SELECT 'production_permission_rows_summary' AS check_name,
       json_agg(row_to_json(x) ORDER BY x.email) AS value
FROM (
  SELECT
    left(p.email, 3) || '***' AS email,
    ur.role,
    coalesce(p.is_super_admin, false) AS is_super_admin,
    up.permission_key,
    up.can_view,
    up.can_edit
  FROM public.profiles p
  LEFT JOIN public.user_roles ur ON ur.user_id = p.id
  LEFT JOIN public.user_permissions up ON up.user_id = p.id
    AND up.permission_key IN ('salaries', 'finance', 'employees', 'settings')
  WHERE p.is_active = true
  ORDER BY p.email, up.permission_key
) x;
