-- ==================================================
-- WASLA BASELINE - 003 OPERATIONS
-- Employees, Apps, Daily Orders, Attendance, Shifts & Leaves
-- ==================================================

-- Employees Table
CREATE TABLE IF NOT EXISTS public.employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  national_id text UNIQUE NOT NULL,
  iqama_number text,
  commercial_record_number text,
  phone text,
  city public.city_enum DEFAULT 'riyadh'::public.city_enum,
  status public.employee_status DEFAULT 'active'::public.employee_status,
  joined_date date DEFAULT CURRENT_DATE,
  bank_iban text,
  bank_name text,
  sponsor_name text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Apps Table (Platforms)
CREATE TABLE IF NOT EXISTS public.apps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL,
  code text UNIQUE NOT NULL,
  app_type public.app_type DEFAULT 'other'::public.app_type,
  icon_url text,
  brand_color text,
  text_color text,
  is_active boolean DEFAULT true,
  is_archived boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);

-- Employee Apps Relation
CREATE TABLE IF NOT EXISTS public.employee_apps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  app_id uuid NOT NULL REFERENCES public.apps(id) ON DELETE CASCADE,
  platform_driver_id text,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now(),
  UNIQUE(employee_id, app_id)
);

-- Platform Accounts
CREATE TABLE IF NOT EXISTS public.platform_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id uuid NOT NULL REFERENCES public.apps(id) ON DELETE CASCADE,
  account_name text NOT NULL,
  account_identifier text NOT NULL,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.account_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.platform_accounts(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  assigned_at timestamptz DEFAULT now(),
  unassigned_at timestamptz
);

-- Daily Shifts
CREATE TABLE IF NOT EXISTS public.daily_shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  shift_type public.shift_type DEFAULT 'morning'::public.shift_type,
  start_time time NOT NULL,
  end_time time NOT NULL,
  target_orders integer DEFAULT 0,
  min_hours numeric(5,2) DEFAULT 8.0,
  created_at timestamptz DEFAULT now()
);

-- Daily Orders Table
CREATE TABLE IF NOT EXISTS public.daily_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_date date NOT NULL,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  app_id uuid NOT NULL REFERENCES public.apps(id) ON DELETE CASCADE,
  order_count integer NOT NULL DEFAULT 0,
  rejected_count integer DEFAULT 0,
  revenue numeric(10,2) DEFAULT 0.00,
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE(order_date, employee_id, app_id)
);

-- Attendance Table
CREATE TABLE IF NOT EXISTS public.attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attendance_date date NOT NULL,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  check_in timestamptz,
  check_out timestamptz,
  hours_worked numeric(5,2) DEFAULT 0.00,
  status_code text DEFAULT 'PRESENT',
  shift_id uuid REFERENCES public.daily_shifts(id),
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE(attendance_date, employee_id)
);

-- Leave Management
CREATE TABLE IF NOT EXISTS public.leave_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  code text UNIQUE NOT NULL,
  days_allowed integer DEFAULT 21,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.leave_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  leave_type_id uuid REFERENCES public.leave_types(id),
  policy_name text NOT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.leave_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_type public.leave_type NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  days_count integer NOT NULL,
  status public.leave_status DEFAULT 'pending'::public.leave_status,
  reason text,
  approved_by uuid REFERENCES auth.users(id),
  approved_at timestamptz,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.leave_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  change_amount numeric(5,2) NOT NULL,
  reason text,
  created_at timestamptz DEFAULT now()
);

-- Targets & Assignments
CREATE TABLE IF NOT EXISTS public.app_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id uuid REFERENCES public.apps(id),
  target_orders integer NOT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.employee_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid REFERENCES public.employees(id),
  target_orders integer NOT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.supervisor_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supervisor_id uuid REFERENCES auth.users(id),
  target_orders integer NOT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.supervisor_employee_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supervisor_id uuid NOT NULL REFERENCES auth.users(id),
  employee_id uuid NOT NULL REFERENCES public.employees(id),
  assigned_at timestamptz DEFAULT now(),
  UNIQUE(supervisor_id, employee_id)
);

-- Operational Documents & Alerts
CREATE TABLE IF NOT EXISTS public.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS public.positions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS public.commercial_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cr_number text UNIQUE NOT NULL,
  company_name text NOT NULL
);

CREATE TABLE IF NOT EXISTS public.alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  message text NOT NULL,
  alert_type text NOT NULL,
  is_resolved boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);
