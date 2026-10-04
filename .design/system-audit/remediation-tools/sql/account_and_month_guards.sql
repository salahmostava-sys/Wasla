-- Minimized disposable database fixture. Never run against production.
INSERT INTO auth.users(id,email) SELECT ('82000000-0000-0000-0000-'||lpad(series.n::text,12,'0'))::uuid AS id,'fixture-'||series.n||'@example.invalid' AS email FROM generate_series(1,6) AS series(n);
INSERT INTO public.profiles(id,name,is_active,is_super_admin) SELECT id,'Fixture' AS fixture_name,id<>'82000000-0000-0000-0000-000000000001' AS is_active,id IN ('82000000-0000-0000-0000-000000000005','82000000-0000-0000-0000-000000000006') AS is_super_admin FROM auth.users;
INSERT INTO public.user_roles(user_id,role) VALUES
('82000000-0000-0000-0000-000000000001','viewer'),
('82000000-0000-0000-0000-000000000002','finance'),
('82000000-0000-0000-0000-000000000003','operations'),
('82000000-0000-0000-0000-000000000004','viewer');
INSERT INTO private.role_permission_templates VALUES ('finance','salaries',true,true,true,true,true),('operations','orders',true,true,true,false,false);
INSERT INTO public.user_permissions(user_id,permission_key,can_edit) VALUES
('82000000-0000-0000-0000-000000000002','settings',true),
('82000000-0000-0000-0000-000000000002','salaries',false),
('82000000-0000-0000-0000-000000000004','orders',false);
INSERT INTO auth.sessions(id,user_id,created_at) SELECT ('83000000-0000-0000-0000-'||right(id::text,12))::uuid AS id,id AS user_id,'2026-01-01' AS created_at FROM auth.users;
INSERT INTO auth.refresh_tokens(user_id,session_id,token) SELECT user_id::text AS user_id,id AS session_id,'fixture-only' AS token FROM auth.sessions;
INSERT INTO public.employees VALUES ('84000000-0000-0000-0000-000000000001');
INSERT INTO public.apps VALUES ('85000000-0000-0000-0000-000000000001');
INSERT INTO public.daily_orders(id,employee_id,app_id,date,orders_count) VALUES
('86000000-0000-0000-0000-000000000001','84000000-0000-0000-0000-000000000001','85000000-0000-0000-0000-000000000001','2026-09-01',1),
('86000000-0000-0000-0000-000000000002','84000000-0000-0000-0000-000000000001','85000000-0000-0000-0000-000000000001','2026-10-01',1);
INSERT INTO public.locked_months(month_year) VALUES ('2026-09');

SELECT set_config('request.jwt.claims','{"sub":"82000000-0000-0000-0000-000000000001","role":"authenticated"}',false);
SET ROLE authenticated;
DO $$ BEGIN
  BEGIN
    UPDATE public.profiles SET is_active=true WHERE id=auth.uid();
    PERFORM public.test_check(NOT (SELECT is_active FROM public.profiles WHERE id=auth.uid()),'disabled user cannot reactivate self');
  EXCEPTION WHEN insufficient_privilege THEN PERFORM public.test_check(true,'disabled user cannot reactivate self'); END;
END $$;
RESET ROLE;
UPDATE public.profiles SET is_active=false WHERE id='82000000-0000-0000-0000-000000000001';

SELECT set_config('request.jwt.claims','{"sub":"82000000-0000-0000-0000-000000000002","role":"authenticated"}',false);
SET ROLE authenticated;
DELETE FROM public.user_permissions WHERE user_id=auth.uid() AND permission_key='salaries';
SELECT public.test_check(EXISTS(SELECT 1 FROM public.user_permissions WHERE user_id=auth.uid() AND permission_key='salaries'),'delegate cannot delete own denial');
SELECT public.test_check(NOT public.has_permission('salaries','pay'),'explicit salary denial remains effective');
UPDATE public.profiles SET name='Allowed edit' WHERE id=auth.uid();
SELECT public.test_check((SELECT name FROM public.profiles WHERE id=auth.uid())='Allowed edit','active user can edit own display name');
UPDATE public.profiles SET is_active=false WHERE id='82000000-0000-0000-0000-000000000004';
SELECT public.test_check(NOT (SELECT is_active FROM public.profiles WHERE id='82000000-0000-0000-0000-000000000004'),'delegate can disable another regular user');
DO $$ BEGIN
  BEGIN
    UPDATE public.profiles SET is_active=false WHERE id='82000000-0000-0000-0000-000000000005';
    PERFORM public.test_check((SELECT is_active FROM public.profiles WHERE id='82000000-0000-0000-0000-000000000005'),'delegate cannot disable a Super Admin');
  EXCEPTION WHEN insufficient_privilege THEN PERFORM public.test_check(true,'delegate cannot disable a Super Admin'); END;
END $$;
RESET ROLE;

SELECT set_config('request.jwt.claims','{"sub":"82000000-0000-0000-0000-000000000003","role":"authenticated"}',false);
SET ROLE authenticated;
SELECT public.test_check(EXISTS(SELECT 1 FROM public.locked_months WHERE month_year='2026-09'),'orders user can see month lock');
DO $$ BEGIN
  BEGIN
    UPDATE public.daily_orders SET orders_count=2 WHERE date='2026-09-01';
    PERFORM public.test_check(false,'locked order update denied');
  EXCEPTION WHEN check_violation THEN PERFORM public.test_check(true,'locked order update denied'); END;
  BEGIN
    INSERT INTO public.daily_orders(employee_id,app_id,date,orders_count) VALUES ('84000000-0000-0000-0000-000000000001','85000000-0000-0000-0000-000000000001','2026-09-02',1);
    PERFORM public.test_check(false,'locked order insert denied');
  EXCEPTION WHEN check_violation THEN PERFORM public.test_check(true,'locked order insert denied'); END;
  BEGIN
    DELETE FROM public.daily_orders WHERE date='2026-09-01';
    PERFORM public.test_check(false,'locked order delete denied');
  EXCEPTION WHEN check_violation THEN PERFORM public.test_check(true,'locked order delete denied'); END;
  BEGIN
    UPDATE public.daily_orders SET date='2026-09-03' WHERE date='2026-10-01';
    PERFORM public.test_check(false,'moving open order into locked month denied');
  EXCEPTION WHEN check_violation THEN PERFORM public.test_check(true,'moving open order into locked month denied'); END;
  BEGIN
    UPDATE public.daily_orders SET date='2026-10-03' WHERE date='2026-09-01';
    PERFORM public.test_check(false,'moving order out of locked month denied');
  EXCEPTION WHEN check_violation THEN PERFORM public.test_check(true,'moving order out of locked month denied'); END;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claims','{}',false);
UPDATE public.daily_orders SET date='2026-10-01' WHERE id='86000000-0000-0000-0000-000000000002';
SELECT set_config('request.jwt.claims','{"sub":"82000000-0000-0000-0000-000000000003","role":"authenticated"}',false);
SET ROLE authenticated;
UPDATE public.daily_orders SET orders_count=3 WHERE date='2026-10-01';
SELECT public.test_check((SELECT orders_count FROM public.daily_orders WHERE date='2026-10-01')=3,'open month stays editable');
RESET ROLE;

SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
SET ROLE service_role;
DO $$ BEGIN
  IF to_regprocedure('public.admin_revoke_user_sessions(uuid)') IS NOT NULL THEN
    PERFORM public.admin_revoke_user_sessions('82000000-0000-0000-0000-000000000002');
    PERFORM public.test_check(NOT EXISTS(SELECT 1 FROM auth.sessions WHERE user_id='82000000-0000-0000-0000-000000000002'),'target sessions removed');
    PERFORM public.test_check(NOT EXISTS(SELECT 1 FROM auth.refresh_tokens WHERE user_id='82000000-0000-0000-0000-000000000002'),'target refresh tokens removed');
    PERFORM public.test_check(EXISTS(SELECT 1 FROM auth.sessions WHERE user_id='82000000-0000-0000-0000-000000000003'),'other user sessions preserved');
  ELSE
    PERFORM public.test_check(false,'target-user revocation RPC exists');
  END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"82000000-0000-0000-0000-000000000002","role":"authenticated","session_id":"83000000-0000-0000-0000-000000000002"}',false);
SET ROLE authenticated;
SELECT public.test_check(NOT public.is_active_user(auth.uid()),'revoked access token cannot use active-user authority');
SELECT public.test_check(NOT public.is_internal_user(),'revoked session cannot use internal-user authority');
DO $$ BEGIN
  IF to_regprocedure('public.admin_revoke_user_sessions(uuid)') IS NOT NULL THEN
    BEGIN
      PERFORM public.admin_revoke_user_sessions('82000000-0000-0000-0000-000000000003');
      PERFORM public.test_check(false,'authenticated cannot call service revocation RPC');
    EXCEPTION WHEN insufficient_privilege THEN PERFORM public.test_check(true,'authenticated cannot call service revocation RPC'); END;
  END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claims','{}',false);
INSERT INTO auth.sessions(id,user_id,created_at) VALUES
('83000000-0000-0000-0000-000000000022','82000000-0000-0000-0000-000000000002',clock_timestamp()+interval '1 second');
SELECT set_config('request.jwt.claims','{"sub":"82000000-0000-0000-0000-000000000002","role":"authenticated","session_id":"83000000-0000-0000-0000-000000000022"}',false);
SET ROLE authenticated;
SELECT public.test_check(public.is_active_user(auth.uid()),'a new login after revocation is allowed');
DO $$ BEGIN
  BEGIN
    UPDATE public.profiles SET sessions_revoked_at=NULL WHERE id=auth.uid();
    PERFORM public.test_check(false,'fresh authenticated session cannot reset revocation cutoff');
  EXCEPTION WHEN insufficient_privilege THEN PERFORM public.test_check(true,'fresh authenticated session cannot reset revocation cutoff'); END;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"82000000-0000-0000-0000-000000000002","role":"authenticated","session_id":"not-a-uuid"}',false);
SET ROLE authenticated;
SELECT public.test_check(NOT public.is_active_user(auth.uid()),'malformed session ID fails closed');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"82000000-0000-0000-0000-000000000002","role":"authenticated"}',false);
SET ROLE authenticated;
SELECT public.test_check(NOT public.is_active_user(auth.uid()),'missing session ID after revocation fails closed');
RESET ROLE;
SELECT set_config('request.jwt.claims','{}',false);
DELETE FROM public.locked_months WHERE month_year='2026-09';
UPDATE public.daily_orders SET orders_count=4 WHERE date='2026-09-01';
SELECT public.test_check((SELECT orders_count FROM public.daily_orders WHERE date='2026-09-01')=4,'unlocked month becomes editable');
INSERT INTO public.locked_months(month_year) VALUES ('2026-09');
SELECT set_config('request.jwt.claims','{"sub":"82000000-0000-0000-0000-000000000005","role":"authenticated","session_id":"83000000-0000-0000-0000-000000000005"}',false);
SET ROLE authenticated;
SELECT public.test_check(public.is_super_admin(auth.uid()),'active Super Admin authority remains allowed');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
SET ROLE service_role;
SELECT public.admin_revoke_user_sessions('82000000-0000-0000-0000-000000000005');
RESET ROLE;
SELECT set_config('request.jwt.claims','{"sub":"82000000-0000-0000-0000-000000000005","role":"authenticated","session_id":"83000000-0000-0000-0000-000000000005"}',false);
SET ROLE authenticated;
SELECT public.test_check(NOT public.is_super_admin(auth.uid()),'revoked Super Admin session cannot use privileged authority');
SELECT public.test_check(NOT public.has_settings_management_access(),'revoked Super Admin session cannot use management authority');
RESET ROLE;
SELECT label,ok FROM public.test_results ORDER BY label;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM public.test_results WHERE NOT ok) THEN RAISE EXCEPTION 'Guard regressions failed'; END IF;
END $$;
