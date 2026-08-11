-- Split settings/report screens from their parent permissions without removing
-- existing access. Administrators can later tailor them independently.
INSERT INTO public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve)
SELECT user_id, 'app_settings', can_view, can_edit, can_delete, can_approve
FROM public.user_permissions
WHERE permission_key = 'apps'
ON CONFLICT (user_id, permission_key) DO NOTHING;

INSERT INTO public.user_permissions (user_id, permission_key, can_view, can_edit, can_delete, can_approve)
SELECT user_id, 'vehicle_report', can_view, can_edit, can_delete, can_approve
FROM public.user_permissions
WHERE permission_key = 'maintenance'
ON CONFLICT (user_id, permission_key) DO NOTHING;
