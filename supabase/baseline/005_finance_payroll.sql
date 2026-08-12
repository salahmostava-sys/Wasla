-- ==================================================
-- WASLA BASELINE - 005 FINANCE & PAYROLL
-- Salary Schemes, Tiers, Pricing Rules, Advances, Slips & Locks
-- ==================================================

-- Salary Schemes
CREATE TABLE IF NOT EXISTS public.salary_schemes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL,
  description text,
  base_salary numeric(10,2) NOT NULL DEFAULT 0.00,
  target_orders integer NOT NULL DEFAULT 0,
  target_bonus numeric(10,2) NOT NULL DEFAULT 0.00,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Salary Scheme Tiers
CREATE TABLE IF NOT EXISTS public.salary_scheme_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scheme_id uuid NOT NULL REFERENCES public.salary_schemes(id) ON DELETE CASCADE,
  tier_order integer NOT NULL DEFAULT 1,
  from_orders integer NOT NULL DEFAULT 0,
  to_orders integer,
  price_per_order numeric(10,2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Salary Tiers (App level)
CREATE TABLE IF NOT EXISTS public.salary_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id uuid NOT NULL REFERENCES public.apps(id) ON DELETE CASCADE,
  min_orders integer NOT NULL DEFAULT 0,
  max_orders integer,
  tier_type text NOT NULL DEFAULT 'per_order' CHECK (tier_type IN ('per_order', 'fixed', 'hybrid')),
  rate_per_order numeric(10,2),
  fixed_amount numeric(10,2),
  extra_rate numeric(10,2),
  priority integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Pricing Rules
CREATE TABLE IF NOT EXISTS public.pricing_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id uuid NOT NULL REFERENCES public.apps(id) ON DELETE CASCADE,
  min_orders integer NOT NULL DEFAULT 0,
  rate_per_order numeric(10,2) NOT NULL,
  effective_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.app_hybrid_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id uuid REFERENCES public.apps(id),
  rule_name text NOT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.app_monthly_activations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id uuid REFERENCES public.apps(id),
  month_year text NOT NULL,
  is_active boolean DEFAULT true,
  UNIQUE(app_id, month_year)
);

CREATE TABLE IF NOT EXISTS public.employee_scheme (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid REFERENCES public.employees(id),
  scheme_id uuid REFERENCES public.salary_schemes(id),
  assigned_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.employee_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid REFERENCES public.employees(id),
  tier_id uuid REFERENCES public.salary_tiers(id),
  assigned_at timestamptz DEFAULT now()
);

-- Advances & Advance Installments (NOT installments!)
CREATE TABLE IF NOT EXISTS public.advances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  amount numeric(10,2) NOT NULL,
  disbursement_date date NOT NULL DEFAULT CURRENT_DATE,
  total_installments integer NOT NULL DEFAULT 1,
  monthly_amount numeric(10,2) NOT NULL,
  first_deduction_month text NOT NULL,
  note text,
  status public.advance_status NOT NULL DEFAULT 'active'::public.advance_status,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.advance_installments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  advance_id uuid NOT NULL REFERENCES public.advances(id) ON DELETE CASCADE,
  month_year text NOT NULL,
  amount numeric(10,2) NOT NULL,
  status public.installment_status NOT NULL DEFAULT 'pending'::public.installment_status,
  deducted_at timestamptz
);

-- External Deductions
CREATE TABLE IF NOT EXISTS public.external_deductions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  source_app_id uuid REFERENCES public.apps(id) ON DELETE SET NULL,
  type public.deduction_type NOT NULL DEFAULT 'fine'::public.deduction_type,
  amount numeric(10,2) NOT NULL,
  incident_date date,
  apply_month text NOT NULL,
  approval_status public.approval_status NOT NULL DEFAULT 'pending'::public.approval_status,
  note text,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Salary Records (Full Production Schema)
CREATE TABLE IF NOT EXISTS public.salary_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  month_year text NOT NULL,
  base_salary numeric(10,2) NOT NULL DEFAULT 0.00,
  allowances numeric(10,2) NOT NULL DEFAULT 0.00,
  attendance_deduction numeric(10,2) NOT NULL DEFAULT 0.00,
  advance_deduction numeric(10,2) NOT NULL DEFAULT 0.00,
  external_deduction numeric(10,2) NOT NULL DEFAULT 0.00,
  manual_deduction numeric(10,2) NOT NULL DEFAULT 0.00,
  manual_deduction_note text,
  net_salary numeric(10,2) NOT NULL DEFAULT 0.00,
  payment_method text NOT NULL DEFAULT 'cash',
  calc_status text NOT NULL DEFAULT 'calculated' CHECK (calc_status IN ('calculated', 'approved', 'paid', 'cancelled')),
  calc_source text NOT NULL DEFAULT 'engine_v1',
  is_approved boolean NOT NULL DEFAULT false,
  approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  version integer NOT NULL DEFAULT 1,
  sheet_snapshot jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(employee_id, month_year)
);

CREATE TABLE IF NOT EXISTS public.salary_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid REFERENCES public.employees(id),
  month_year text NOT NULL,
  draft_data jsonb NOT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.salary_month_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month_year text UNIQUE NOT NULL,
  snapshot_data jsonb NOT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.scheme_month_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month_year text UNIQUE NOT NULL,
  snapshot_data jsonb NOT NULL,
  created_at timestamptz DEFAULT now()
);

-- Locks & Templates
CREATE TABLE IF NOT EXISTS public.salary_slip_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL,
  template_html text NOT NULL,
  is_default boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.locked_months (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month date UNIQUE NOT NULL,
  locked_by uuid REFERENCES auth.users(id),
  locked_at timestamptz DEFAULT now()
);

-- Financial P&L, Treasury & Wallets
CREATE TABLE IF NOT EXISTS public.pl_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month_year text NOT NULL,
  revenue numeric(10,2) DEFAULT 0.00,
  expenses numeric(10,2) DEFAULT 0.00,
  net_profit numeric(10,2) DEFAULT 0.00,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.treasury_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_name text UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS public.treasury_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES public.treasury_categories(id),
  amount numeric(10,2) NOT NULL,
  notes text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.employee_wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid REFERENCES public.employees(id),
  amount numeric(10,2) NOT NULL,
  transaction_type text NOT NULL,
  created_at timestamptz DEFAULT now()
);
