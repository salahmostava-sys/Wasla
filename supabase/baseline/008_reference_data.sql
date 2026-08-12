-- ==================================================
-- WASLA BASELINE - 008 REFERENCE DATA
-- Clean Reference & Configuration Data for Fresh Database
-- ==================================================

-- 1. Roles Seeding
INSERT INTO public.roles (name, display_name_ar, display_name_en, description)
VALUES 
  ('admin', 'مدير النظام', 'Administrator', 'Full system control'),
  ('hr', 'الموارد البشرية', 'Human Resources', 'HR and employee management'),
  ('supervisor', 'مشرف', 'Supervisor', 'Operational supervisor'),
  ('operations', 'تشغيل', 'Operations Staff', 'Day to day operations'),
  ('finance', 'مالية', 'Finance Manager', 'Financial management & payroll'),
  ('rider', 'مندوب / سائق', 'Rider / Driver', 'Field rider access'),
  ('viewer', 'مراقب', 'Read-only Viewer', 'View only access')
ON CONFLICT (name) DO NOTHING;

-- 2. Default System Settings
INSERT INTO public.system_settings (key, value, description)
VALUES 
  ('iqama_alert_days', '30'::jsonb, 'Days before iqama expiry to send alert'),
  ('company_name', '"وسلة"'::jsonb, 'System Brand Name')
ON CONFLICT (key) DO NOTHING;

-- 3. Default Attendance Status Configs
INSERT INTO public.attendance_status_configs (status_code, display_name_ar, display_name_en, is_deductible, deduction_multiplier)
VALUES
  ('PRESENT', 'حضور', 'Present', false, 0.0),
  ('ABSENT', 'غياب', 'Absent', true, 1.0),
  ('LATE', 'تأخير', 'Late', true, 0.5),
  ('LEAVE', 'إجازة', 'Leave', false, 0.0)
ON CONFLICT (status_code) DO NOTHING;
