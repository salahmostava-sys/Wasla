-- Disposable local validation ONLY — not for Production.
-- Ensures the bootstrap email exists before applying 20260813150000_profiles_super_admin.sql
-- when validating baseline + forward migrations on a fresh local database.

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

INSERT INTO auth.users (
  id,
  instance_id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  created_at,
  updated_at,
  confirmation_token,
  recovery_token,
  email_change_token_new,
  email_change
)
SELECT
  'a0000000-0000-4000-8000-000000000001',
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  'Salah@gmail.com',
  extensions.crypt('local-bootstrap-only', extensions.gen_salt('bf')),
  now(),
  now(),
  now(),
  '',
  '',
  '',
  ''
WHERE NOT EXISTS (
  SELECT 1 FROM auth.users u WHERE lower(u.email) = lower('Salah@gmail.com')
);

INSERT INTO public.profiles (id, email, name, is_active)
SELECT
  u.id,
  u.email,
  'Salah',
  true
FROM auth.users u
WHERE lower(u.email) = lower('Salah@gmail.com')
ON CONFLICT (id) DO UPDATE
SET email = EXCLUDED.email,
    name = COALESCE(public.profiles.name, EXCLUDED.name),
    is_active = true;

INSERT INTO public.user_roles (user_id, role)
SELECT u.id, 'admin'::public.app_role
FROM auth.users u
WHERE lower(u.email) = lower('Salah@gmail.com')
ON CONFLICT (user_id, role) DO NOTHING;
