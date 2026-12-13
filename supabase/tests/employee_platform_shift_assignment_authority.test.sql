-- Employee edit permission is enough to assign an employee to a shift or hybrid
-- platform from the Employees page; salary-scheme edit permission is no longer
-- required for the assignment itself. Removing a platform still needs the
-- employee delete permission (enforced by save_employee_platform_assignments).
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;

SELECT plan(8);

INSERT INTO auth.users (id, email) VALUES
  ('e5a00000-0000-4000-8000-000000000001', 'ops-editor@example.test'),
  ('e5a00000-0000-4000-8000-000000000002', 'ops-remover@example.test'),
  ('e5a00000-0000-4000-8000-000000000003', 'employee-viewer@example.test');

INSERT INTO public.profiles (id, name, email, is_active) VALUES
  ('e5a00000-0000-4000-8000-000000000001', 'Operations editor', 'ops-editor@example.test', true),
  ('e5a00000-0000-4000-8000-000000000002', 'Operations remover', 'ops-remover@example.test', true),
  ('e5a00000-0000-4000-8000-000000000003', 'Employee viewer', 'employee-viewer@example.test', true)
ON CONFLICT (id) DO UPDATE SET is_active = true;

INSERT INTO public.user_roles (user_id, role) VALUES
  ('e5a00000-0000-4000-8000-000000000001', 'operations'),
  ('e5a00000-0000-4000-8000-000000000002', 'operations'),
  ('e5a00000-0000-4000-8000-000000000003', 'viewer');

-- Explicit rows: a missing permission row denies.
INSERT INTO public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve, can_pay) VALUES
  ('e5a00000-0000-4000-8000-000000000001', 'employees', true, true, false, false, false),
  ('e5a00000-0000-4000-8000-000000000001', 'salary_schemes', false, false, false, false, false),
  ('e5a00000-0000-4000-8000-000000000002', 'employees', true, true, true, false, false),
  ('e5a00000-0000-4000-8000-000000000002', 'salary_schemes', false, false, false, false, false),
  ('e5a00000-0000-4000-8000-000000000003', 'employees', true, false, false, false, false),
  ('e5a00000-0000-4000-8000-000000000003', 'salary_schemes', false, false, false, false, false)
ON CONFLICT (user_id, permission_key) DO UPDATE SET
  can_view = EXCLUDED.can_view,
  can_edit = EXCLUDED.can_edit,
  can_delete = EXCLUDED.can_delete,
  can_approve = EXCLUDED.can_approve,
  can_pay = EXCLUDED.can_pay;

INSERT INTO public.apps (id, name, work_type) VALUES
  ('e5a00000-0000-4000-8000-000000000201', 'assignment test hybrid app', 'hybrid'),
  ('e5a00000-0000-4000-8000-000000000202', 'assignment test shift app', 'shift');

INSERT INTO public.employees (id, name) VALUES
  ('e5a00000-0000-4000-8000-000000000101', 'Assignment test employee');

-- 1-2. An operations user with employee edit (no salary-scheme access) assigns
-- hybrid and shift platforms through the Employees page RPC.
SELECT set_config('request.jwt.claims', '{"sub":"e5a00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$SELECT public.save_employee_platform_assignments(
      'e5a00000-0000-4000-8000-000000000101',
      ARRAY['e5a00000-0000-4000-8000-000000000201']::uuid[])$$,
  'employee edit permission assigns a hybrid platform'
);
SELECT lives_ok(
  $$SELECT public.save_employee_platform_assignments(
      'e5a00000-0000-4000-8000-000000000101',
      ARRAY['e5a00000-0000-4000-8000-000000000201', 'e5a00000-0000-4000-8000-000000000202']::uuid[])$$,
  'employee edit permission assigns a shift platform'
);
RESET ROLE;

SELECT is(
  (SELECT count(*)::integer FROM public.employee_apps WHERE employee_id = 'e5a00000-0000-4000-8000-000000000101'),
  2,
  'both shift-type assignments were saved'
);

-- 4. Removing still needs the employee delete permission.
SET LOCAL ROLE authenticated;
SELECT throws_ok(
  $$SELECT public.save_employee_platform_assignments(
      'e5a00000-0000-4000-8000-000000000101',
      ARRAY['e5a00000-0000-4000-8000-000000000201']::uuid[])$$,
  '42501',
  'Employee delete permission is required to remove a platform',
  'removing a platform without employee delete permission is refused'
);
RESET ROLE;

-- 5. With employee delete permission, a shift platform can be removed without
-- salary-scheme access.
SELECT set_config('request.jwt.claims', '{"sub":"e5a00000-0000-4000-8000-000000000002","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT lives_ok(
  $$SELECT public.save_employee_platform_assignments(
      'e5a00000-0000-4000-8000-000000000101',
      ARRAY['e5a00000-0000-4000-8000-000000000201']::uuid[])$$,
  'employee edit and delete permissions remove a shift platform'
);
RESET ROLE;

SELECT is(
  (SELECT count(*)::integer FROM public.employee_apps
   WHERE employee_id = 'e5a00000-0000-4000-8000-000000000101'
     AND app_id = 'e5a00000-0000-4000-8000-000000000202'),
  0,
  'the shift assignment was removed'
);

-- 7. The trigger itself still refuses a signed-in user without employee edit,
-- even on a write path that bypasses RLS.
SELECT set_config('request.jwt.claims', '{"sub":"e5a00000-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT throws_ok(
  $$INSERT INTO public.employee_apps (employee_id, app_id, status)
    VALUES ('e5a00000-0000-4000-8000-000000000101', 'e5a00000-0000-4000-8000-000000000202', 'active')$$,
  '42501',
  'Employee edit permission is required to change shift or hybrid employee assignments',
  'the guard refuses shift assignments from users without employee edit'
);

-- 8. Service-side writes (no signed-in user) are unaffected.
SELECT set_config('request.jwt.claims', '', true);
SELECT lives_ok(
  $$INSERT INTO public.employee_apps (employee_id, app_id, status)
    VALUES ('e5a00000-0000-4000-8000-000000000101', 'e5a00000-0000-4000-8000-000000000202', 'active')$$,
  'service-side writes bypass the guard'
);

SELECT * FROM finish();
ROLLBACK;
