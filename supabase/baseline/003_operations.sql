-- ==================================================
-- WASLA BASELINE - 003 OPERATIONS
-- Employees, Apps, Orders, Attendance, Platform Accounts
-- Generated from migration source of truth
-- ==================================================

-- DEPARTMENTS
CREATE TABLE IF NOT EXISTS public.departments (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  name_en TEXT,
  description TEXT,
  manager_id UUID,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;

-- POSITIONS
CREATE TABLE IF NOT EXISTS public.positions (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  name_en TEXT,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  description TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.positions ENABLE ROW LEVEL SECURITY;

-- EMPLOYEES
CREATE TABLE IF NOT EXISTS public.employees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  name_en TEXT,
  phone TEXT,
  national_id TEXT UNIQUE,
  iban TEXT,
  is_sponsored BOOLEAN NOT NULL DEFAULT false,
  dob DATE,
  -- Source: 20260308160641_33fe96e5-0f81-4488-8186-8436064285db.sql
  birth_date DATE,
  residency_expiry DATE,
  license_has BOOLEAN NOT NULL DEFAULT false,
  license_expiry DATE,
  email TEXT,
  salary_type public.salary_type NOT NULL DEFAULT 'orders',
  base_salary NUMERIC(10,2) NOT NULL DEFAULT 0,
  allowances JSONB DEFAULT '{}',
  status public.employee_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  job_title text,
  join_date date,
  bank_account_number text,
  license_status public.license_status_enum DEFAULT 'no_license',
  sponsorship_status public.sponsorship_status_enum DEFAULT 'not_sponsored',
  id_photo_url text,
  license_photo_url text,
  personal_photo_url text,
  -- Source: 20260404010000_cleanup_employee_code_and_employee_cities.sql
  preferred_language text NOT NULL DEFAULT 'ar' CHECK (preferred_language IN ('ar', 'en')),
  nationality text,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  -- Source: 20260309004512_08955870-3030-4d1b-841a-781651a23ca5.sql
  position_id UUID REFERENCES public.positions(id) ON DELETE SET NULL,
  probation_end_date date NULL,
  health_insurance_expiry date,
  role_id UUID REFERENCES public.roles(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  commercial_record TEXT,
  -- Source: 20260404010000_cleanup_employee_code_and_employee_cities.sql
  city text,
  cities text[] DEFAULT '{}'::text[],
  iqama_photo_url text,
  telegram_chat_id BIGINT,
  telegram_username TEXT,
  telegram_notifications_enabled BOOLEAN DEFAULT true,
  telegram_first_used_at timestamptz,
  -- Source: 20260801193341_telegram_bot_usage_and_broadcast.sql
  telegram_last_used_at timestamptz,
  telegram_usage_count bigint NOT NULL DEFAULT 0,
  telegram_last_action text,
  CONSTRAINT employees_telegram_usage_count_check CHECK (telegram_usage_count >= 0),
  CONSTRAINT employees_name_not_empty CHECK (name IS NOT NULL AND length(btrim(name)) > 0)
);
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;

-- EMPLOYEE_ROLES (requires employees + roles from 002)
CREATE TABLE IF NOT EXISTS public.employee_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  UNIQUE (employee_id, role_id)
);
ALTER TABLE public.employee_roles ENABLE ROW LEVEL SECURITY;

-- APPS (scheme_id FK deferred to 005 after salary_schemes)
CREATE TABLE IF NOT EXISTS public.apps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  name_en TEXT,
  logo_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  brand_color TEXT NOT NULL DEFAULT '#6366f1', /* NOSONAR */
  -- Source: 20260308084923_1221af4a-eb12-4835-96fb-9562bcc2249c.sql
  text_color TEXT NOT NULL DEFAULT '#ffffff',
  scheme_id UUID,
  custom_columns JSONB DEFAULT '[]'::jsonb,
  is_archived BOOLEAN DEFAULT FALSE,
  -- Source: 20260405000000_add_shifts_and_hybrid_work_types.sql
  work_type TEXT DEFAULT 'orders',
  CONSTRAINT apps_work_type_check CHECK (work_type IN ('orders', 'shift', 'hybrid'))
);
ALTER TABLE public.apps ENABLE ROW LEVEL SECURITY;

-- EMPLOYEE_APPS
CREATE TABLE IF NOT EXISTS public.employee_apps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  app_id UUID NOT NULL REFERENCES public.apps(id),
  username TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  joined_date DATE,
  UNIQUE(employee_id, app_id)
);
ALTER TABLE public.employee_apps ENABLE ROW LEVEL SECURITY;

-- APP_TARGETS
CREATE TABLE IF NOT EXISTS public.app_targets (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  app_id uuid NOT NULL REFERENCES public.apps(id) ON DELETE CASCADE,
  month_year text NOT NULL,
  target_orders integer NOT NULL DEFAULT 0,
  -- Sources: 20260726010000_rider_daily_notification_rows.sql and
  -- 20260727010000_rider_daily_rows_report_skip_reasons.sql. Both final
  -- routines return this value as integer; a missing target remains NULL.
  employee_target_orders integer,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE (app_id, month_year)
);
ALTER TABLE public.app_targets ENABLE ROW LEVEL SECURITY;

-- APP_HYBRID_RULES
CREATE TABLE IF NOT EXISTS public.app_hybrid_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id UUID NOT NULL REFERENCES apps(id) ON DELETE CASCADE UNIQUE,
  min_hours_for_shift DECIMAL(4,2) NOT NULL CHECK (min_hours_for_shift > 0),
  shift_rate DECIMAL(10,2) NOT NULL CHECK (shift_rate >= 0),
  fallback_to_orders BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.app_hybrid_rules ENABLE ROW LEVEL SECURITY;

-- APP_MONTHLY_ACTIVATIONS
CREATE TABLE IF NOT EXISTS public.app_monthly_activations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id UUID NOT NULL REFERENCES public.apps(id) ON DELETE CASCADE,
  month_year TEXT NOT NULL, -- Format: YYYY-MM,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE(app_id, month_year)
);
ALTER TABLE public.app_monthly_activations ENABLE ROW LEVEL SECURITY;

-- ORDER_IMPORT_BATCHES (before daily_orders.import_batch_id FK)
CREATE TABLE IF NOT EXISTS public.order_import_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  month_year TEXT NOT NULL CHECK (month_year ~ '^\d{4}-\d{2}$'),
  source_type TEXT NOT NULL DEFAULT 'manual',
  file_name TEXT,
  target_app_id UUID REFERENCES public.apps(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  total_rows INTEGER NOT NULL DEFAULT 0 CHECK (total_rows >= 0),
  imported_rows INTEGER NOT NULL DEFAULT 0 CHECK (imported_rows >= 0),
  skipped_rows INTEGER NOT NULL DEFAULT 0 CHECK (skipped_rows >= 0),
  error_count INTEGER NOT NULL DEFAULT 0 CHECK (error_count >= 0),
  error_summary JSONB NOT NULL DEFAULT '[]'::jsonb,
  meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  started_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (source_type IN ('manual', 'excel', 'api')),
  CHECK (status IN ('pending', 'completed', 'failed'))
);
ALTER TABLE public.order_import_batches ENABLE ROW LEVEL SECURITY;

-- DAILY_ORDERS
CREATE TABLE IF NOT EXISTS public.daily_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  app_id UUID NOT NULL REFERENCES public.apps(id),
  orders_count INT NOT NULL DEFAULT 0,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Source: 20260324193000_erd_foundation_roles_salary_structure.sql
  status TEXT NOT NULL DEFAULT 'confirmed'
    CONSTRAINT daily_orders_status_check
    CHECK (status IN ('draft', 'confirmed', 'cancelled')),
  source TEXT NOT NULL DEFAULT 'manual',
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  import_batch_id UUID REFERENCES public.order_import_batches(id) ON DELETE SET NULL,
  UNIQUE(employee_id, date, app_id)
);
ALTER TABLE public.daily_orders ENABLE ROW LEVEL SECURITY;

-- DAILY_SHIFTS
CREATE TABLE IF NOT EXISTS public.daily_shifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  app_id UUID NOT NULL REFERENCES apps(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  hours_worked DECIMAL(4,2) NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  CONSTRAINT daily_shifts_unique_employee_app_date UNIQUE(employee_id, app_id, date),
  -- Source: 20260503000003_allow_negative_hours_worked.sql.
  CONSTRAINT daily_shifts_hours_worked_valid CHECK (
    hours_worked = 1 OR hours_worked = -1 OR hours_worked = -2 OR hours_worked > 0
  )
);
ALTER TABLE public.daily_shifts ENABLE ROW LEVEL SECURITY;

-- ATTENDANCE
CREATE TABLE IF NOT EXISTS public.attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  status public.attendance_status NOT NULL DEFAULT 'present',
  note TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  total_hours NUMERIC(6,2),
  -- Source: 20260326013000_supabase_single_backend_phase1_core_rls_audit_rpc.sql
  late BOOLEAN NOT NULL DEFAULT false,
  early_leave BOOLEAN NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  check_in TIME,
  check_out TIME,
  UNIQUE(employee_id, date),
  CONSTRAINT attendance_check_out_after_check_in_chk CHECK (check_out IS NULL OR check_in IS NULL OR check_out >= check_in)
);
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;

-- ATTENDANCE_STATUS_CONFIGS
CREATE TABLE IF NOT EXISTS public.attendance_status_configs (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL,
  color text NOT NULL DEFAULT '#6366f1', /* NOSONAR */
  created_at timestamptz DEFAULT now()
);
ALTER TABLE public.attendance_status_configs ENABLE ROW LEVEL SECURITY;

-- PLATFORM_ACCOUNTS
CREATE TABLE IF NOT EXISTS public.platform_accounts (
  id UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  app_id UUID        NOT NULL REFERENCES public.apps(id) ON DELETE CASCADE,
  employee_id UUID        REFERENCES public.employees(id) ON DELETE SET NULL,
  account_username TEXT        NOT NULL,
  account_id_on_platform TEXT,
  iqama_number TEXT,
  iqama_expiry_date DATE,
  status TEXT        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.platform_accounts ENABLE ROW LEVEL SECURITY;

-- ACCOUNT_ASSIGNMENTS
CREATE TABLE IF NOT EXISTS public.account_assignments (
  id UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  account_id UUID        NOT NULL REFERENCES public.platform_accounts(id) ON DELETE CASCADE,
  employee_id UUID        NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  -- The first effective CREATE TABLE is 20260321000001_platform_accounts.sql.
  -- A later CREATE TABLE IF NOT EXISTS default never altered the existing column.
  start_date DATE        NOT NULL,
  end_date DATE,
  month_year TEXT        NOT NULL,
  notes TEXT,
  created_by UUID        REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Source: 20260321000001_platform_accounts.sql
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.account_assignments ENABLE ROW LEVEL SECURITY;

-- EMPLOYEE_TARGETS
CREATE TABLE IF NOT EXISTS public.employee_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  month_year TEXT NOT NULL CHECK (month_year ~ '^\d{4}-\d{2}$'),
  monthly_target_orders INTEGER NOT NULL DEFAULT 0 CHECK (monthly_target_orders >= 0),
  daily_target_orders INTEGER NOT NULL DEFAULT 0 CHECK (daily_target_orders >= 0),
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, month_year)
);
ALTER TABLE public.employee_targets ENABLE ROW LEVEL SECURITY;

-- SUPERVISOR_EMPLOYEE_ASSIGNMENTS
CREATE TABLE IF NOT EXISTS public.supervisor_employee_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supervisor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date DATE,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT supervisor_employee_assignments_dates_chk CHECK (end_date IS NULL OR end_date >= start_date),
  CONSTRAINT supervisor_employee_assignments_unique_open UNIQUE (supervisor_id, employee_id, start_date)
);
ALTER TABLE public.supervisor_employee_assignments ENABLE ROW LEVEL SECURITY;

-- SUPERVISOR_TARGETS
CREATE TABLE IF NOT EXISTS public.supervisor_targets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  supervisor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  month_year TEXT NOT NULL,
  target_orders NUMERIC(10, 0) NOT NULL DEFAULT 0,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT supervisor_targets_month_fmt_chk CHECK (month_year ~ '^\d{4}-\d{2}$'),
  CONSTRAINT supervisor_targets_target_non_negative_chk CHECK (target_orders >= 0),
  CONSTRAINT supervisor_targets_unique UNIQUE (supervisor_id, month_year)
);
ALTER TABLE public.supervisor_targets ENABLE ROW LEVEL SECURITY;

-- EMPLOYEE_TIERS
CREATE TABLE IF NOT EXISTS public.employee_tiers (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  -- Source: 20260709232000_make_tier_employee_optional.sql.
  employee_id UUID REFERENCES public.employees(id) ON DELETE CASCADE,
  package_type TEXT NOT NULL DEFAULT 'شريحة أساسية',
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  renewal_date DATE NOT NULL,
  delivery_status TEXT NOT NULL DEFAULT 'pending',
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  sim_number text,
  -- Source: 20260318090223_4fe00ba3-9c12-481b-8ba1-2683f82edffa.sql
  app_ids jsonb NOT NULL DEFAULT '[]'::jsonb
);
ALTER TABLE public.employee_tiers ENABLE ROW LEVEL SECURITY;

-- SYSTEM_SETTINGS
CREATE TABLE IF NOT EXISTS public.system_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Source: 20260723000000_rebrand_to_wasla.sql. These remain client-company labels.
  project_name_ar text NOT NULL DEFAULT '',
  project_name_en text NOT NULL DEFAULT '',
  project_subtitle_ar text NOT NULL DEFAULT 'إدارة المناديب',
  project_subtitle_en text NOT NULL DEFAULT 'Rider Management',
  logo_url text,
  default_language text NOT NULL DEFAULT 'ar',
  theme text NOT NULL DEFAULT 'light',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  iqama_alert_days INTEGER NOT NULL DEFAULT 90
);
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;

-- COMMERCIAL_RECORDS
CREATE TABLE IF NOT EXISTS public.commercial_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  registration_number text,
  -- Source: 20260712043000_add_commercial_record_renewal_details.sql
  residency_renewal_monthly_cost numeric(12,2),
  residency_renewal_cost_period text NOT NULL DEFAULT 'monthly',
  CONSTRAINT commercial_records_residency_renewal_monthly_cost_non_negative
    CHECK (residency_renewal_monthly_cost IS NULL OR residency_renewal_monthly_cost >= 0),
  CONSTRAINT commercial_records_residency_renewal_cost_period_check
    CHECK (residency_renewal_cost_period IN ('monthly', 'yearly')),
  CONSTRAINT commercial_records_name_not_blank CHECK (btrim(name) <> '')
);
ALTER TABLE public.commercial_records ENABLE ROW LEVEL SECURITY;

-- TRADE_REGISTERS
CREATE TABLE IF NOT EXISTS public.trade_registers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  name_en TEXT,
  cr_number TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  mol_establishment_number text,
  address text,
  employer_iban text,
  employer_bank_code text,
  tax_number text
);
ALTER TABLE public.trade_registers ENABLE ROW LEVEL SECURITY;

-- EDGE_RATE_LIMITS
CREATE TABLE IF NOT EXISTS public.edge_rate_limits (
  key text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  request_count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.edge_rate_limits ENABLE ROW LEVEL SECURITY;

-- ADMIN_ACTION_LOG
CREATE TABLE IF NOT EXISTS public.admin_action_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL,
  table_name text NULL,
  record_id text NULL,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE public.admin_action_log ENABLE ROW LEVEL SECURITY;

-- AUDIT_LOG
CREATE TABLE IF NOT EXISTS public.audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id),
  action TEXT NOT NULL,
  table_name TEXT NOT NULL,
  record_id UUID,
  old_value JSONB,
  new_value JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

-- ALERTS
CREATE TABLE IF NOT EXISTS public.alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL,
  entity_id UUID,
  entity_type TEXT,
  due_date DATE,
  is_resolved BOOLEAN NOT NULL DEFAULT false,
  resolved_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  message TEXT,
  details JSONB,
  source_key TEXT,
  -- Source: 20260714020000_alert_workflow_center.sql
  status TEXT NOT NULL DEFAULT 'open',
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  estimated_cost NUMERIC(12,2),
  resolution_note TEXT,
  snoozed_until DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT alerts_status_check
    CHECK (status IN ('open', 'in_progress', 'snoozed', 'resolved')),
  CONSTRAINT alerts_estimated_cost_check
    CHECK (estimated_cost IS NULL OR estimated_cost >= 0)
);
ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;

