-- ==================================================
-- WASLA BASELINE - 008 REFERENCE DATA
-- Required seed data for fresh database
-- Generated from migration source of truth
-- ==================================================

-- Apps seed data (from 20260226083236)
INSERT INTO public.apps (name, name_en, is_active) VALUES
  ('هنقر', 'Hunger Station', true),
  ('كيتا', 'Keeta', true),
  ('طبو', 'Tobo', true),
  ('جاهز', 'Jahiz', true),
  ('نينجا', 'Ninja', true)
ON CONFLICT DO NOTHING;

-- Roles seed data (from 20260324193000 + 20260324220000 finance role)
INSERT INTO public.roles (title, permissions) VALUES
  ('admin', '{"*": {"view": true, "edit": true, "delete": true}}'::jsonb),
  ('hr', '{"employees": {"view": true, "edit": true}, "attendance": {"view": true, "edit": true}}'::jsonb),
  ('finance', '{"salary": {"view": true, "edit": true}, "orders": {"view": true}}'::jsonb),
  ('accountant', '{"salary": {"view": true, "edit": true}, "orders": {"view": true}}'::jsonb),
  ('viewer', '{"*": {"view": true, "edit": false, "delete": false}}'::jsonb),
  ('operations', '{"orders": {"view": true, "edit": true}, "platform_accounts": {"view": true, "edit": true}}'::jsonb)
ON CONFLICT (title) DO NOTHING;
