-- ==================================================
-- WASLA BASELINE - 002 AUTH & PERMISSIONS
-- Profiles, Roles, User Roles, Permissions & Auth Helpers
-- ==================================================

-- Profiles Table (Linked to auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  name text,
  name_en text,
  avatar_url text,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Roles Table
CREATE TABLE IF NOT EXISTS public.roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL,
  display_name_ar text NOT NULL,
  display_name_en text NOT NULL,
  description text,
  created_at timestamptz DEFAULT now()
);

-- Permissions Table
CREATE TABLE IF NOT EXISTS public.permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  category text NOT NULL,
  description text,
  created_at timestamptz DEFAULT now()
);

-- User Roles Bridge
CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz DEFAULT now(),
  UNIQUE(user_id, role)
);

-- Role Permissions Bridge
CREATE TABLE IF NOT EXISTS public.role_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  UNIQUE(role_id, permission_id)
);

-- User Permissions Source of Truth
CREATE TABLE IF NOT EXISTS public.user_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  permission_code text NOT NULL,
  is_granted boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  UNIQUE(user_id, permission_code)
);

-- Auth Helper: Get My Role (Returns text to match final production signature)
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (
      SELECT ur.role::text
      FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
      ORDER BY CASE ur.role
        WHEN 'admin'::public.app_role THEN 1
        WHEN 'hr'::public.app_role THEN 2
        WHEN 'finance'::public.app_role THEN 3
        WHEN 'operations'::public.app_role THEN 4
        WHEN 'supervisor'::public.app_role THEN 5
        WHEN 'rider'::public.app_role THEN 6
        ELSE 7
      END
      LIMIT 1
    ),
    'viewer'
  );
$$;

-- Auth Helper: Has Role
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role = _role
  );
$$;

-- Auth Helper: Is Active User
CREATE OR REPLACE FUNCTION public.is_active_user(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = _user_id AND is_active = true
  );
$$;

-- Auth Helper: Has Permission
CREATE OR REPLACE FUNCTION public.has_permission(p_permission text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_granted boolean;
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;

  SELECT is_granted INTO v_granted
  FROM public.user_permissions
  WHERE user_id = auth.uid() AND permission_code = p_permission;

  IF v_granted IS NOT NULL THEN RETURN v_granted; END IF;

  SELECT true INTO v_granted
  FROM public.user_roles ur
  JOIN public.role_permissions rp ON rp.role_id = (SELECT id FROM public.roles WHERE name = ur.role::text)
  JOIN public.permissions p ON p.id = rp.permission_id
  WHERE ur.user_id = auth.uid() AND p.code = p_permission;

  RETURN COALESCE(v_granted, false);
END;
$$;

-- Auth Trigger: Handle New User Registration
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, name, avatar_url, is_active)
  VALUES (
    new.id,
    new.email,
    COALESCE(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', new.email),
    new.raw_user_meta_data->>'avatar_url',
    false
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    name = COALESCE(EXCLUDED.name, public.profiles.name),
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url);
  RETURN new;
END;
$$;
