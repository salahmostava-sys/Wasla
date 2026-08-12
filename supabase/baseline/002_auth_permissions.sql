-- ==================================================
-- WASLA BASELINE - 002 AUTH & PERMISSIONS
-- Profiles, Roles, User Roles, Permissions & Auth Helpers
-- ==================================================

-- Profiles Table (Links to auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  email text,
  phone text,
  avatar_url text,
  role public.user_role DEFAULT 'rider'::public.user_role,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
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
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  UNIQUE(user_id, role_id)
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
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  permission_code text NOT NULL,
  is_granted boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  UNIQUE(user_id, permission_code)
);

-- Auth Helper: Get My Role
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS public.user_role
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role public.user_role;
BEGIN
  SELECT r.name::public.user_role INTO v_role
  FROM public.user_roles ur
  JOIN public.roles r ON r.id = ur.role_id
  WHERE ur.user_id = auth.uid()
  LIMIT 1;

  IF v_role IS NULL THEN
    SELECT role INTO v_role FROM public.profiles WHERE id = auth.uid();
  END IF;

  RETURN COALESCE(v_role, 'rider'::public.user_role);
END;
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

  -- Check explicit user permission
  SELECT is_granted INTO v_granted
  FROM public.user_permissions
  WHERE user_id = auth.uid() AND permission_code = p_permission;

  IF v_granted IS NOT NULL THEN RETURN v_granted; END IF;

  -- Check role permissions
  SELECT true INTO v_granted
  FROM public.user_roles ur
  JOIN public.role_permissions rp ON rp.role_id = ur.role_id
  JOIN public.permissions p ON p.id = rp.permission_id
  WHERE ur.user_id = auth.uid() AND p.code = p_permission;

  RETURN COALESCE(v_granted, false);
END;
$$;
