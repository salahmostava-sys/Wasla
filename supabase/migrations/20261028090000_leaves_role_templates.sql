-- Role templates for the 'leaves' permission key.
--
-- leave_requests RLS and the leave approval RPC check
-- has_permission('leaves', 'view' | 'write' | 'delete' | 'approve'), but
-- private.role_permission_templates never had a 'leaves' row, so a user
-- without an explicit user_permissions row was denied every leave action
-- whatever their role. These rows mirror DEFAULT_PERMISSIONS.leaves in
-- frontend/shared/hooks/usePermissions.ts, which the Users & Permissions
-- screen writes as explicit rows on "reset to role defaults": admin and hr
-- can approve leave requests, nobody can "pay" leaves.
--
-- Existing accounts: until now the screen forced can_approve = false on every
-- non-salaries row it saved, so no explicit 'leaves' row could carry approval.
-- Product decision 2026-10-28: apply the new default to existing admin and hr
-- accounts that already edit leaves. Every other explicit row is unchanged.

BEGIN;

INSERT INTO private.role_permission_templates (
  role, permission_key, can_view, can_edit, can_delete, can_approve, can_pay
)
VALUES
  ('admin'::public.app_role, 'leaves', true, true, true, true, false),
  ('hr'::public.app_role, 'leaves', true, true, false, true, false),
  ('finance'::public.app_role, 'leaves', true, false, false, false, false),
  ('operations'::public.app_role, 'leaves', false, false, false, false, false),
  ('viewer'::public.app_role, 'leaves', false, false, false, false, false)
ON CONFLICT (role, permission_key) DO NOTHING;

UPDATE public.user_permissions AS permission
SET can_approve = true
FROM public.user_roles AS user_role
WHERE permission.user_id = user_role.user_id
  AND permission.permission_key = 'leaves'
  AND permission.can_edit IS TRUE
  AND permission.can_approve IS NOT TRUE
  AND user_role.role IN ('admin'::public.app_role, 'hr'::public.app_role);

COMMIT;
