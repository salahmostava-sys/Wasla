-- ==================================================
-- WASLA BASELINE - 005 FINANCE & PAYROLL
-- Salary Schemes, Tiers, Pricing Rules, Advances, Slips & Locks
-- ==================================================

-- Salary Schemes
CREATE TABLE IF NOT EXISTS public.salary_schemes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text UNIQUE NOT NULL,
  description text,
  base_salary numeric(10,2) DEFAULT 0.00,
  target_orders integer DEFAULT 0,
  target_bonus numeric(10,2) DEFAULT 0.00,
  per_order_rate numeric(10,2) DEFAULT 0.00,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

-- Salary Tiers
CREATE TABLE IF NOT EXISTS public.salary_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scheme_id uuid NOT NULL REFERENCES public.salary_schemes(id) ON DELETE CASCADE,
  min_orders integer NOT NULL,
  max_orders integer,
  rate_per_order numeric(10,2) NOT NULL,
  tier_bonus numeric(10,2) DEFAULT 0.00,
  created_at timestamptz DEFAULT now()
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

-- Advances & Installments
CREATE TABLE IF NOT EXISTS public.advances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  amount numeric(10,2) NOT NULL,
  installments_count integer DEFAULT 1,
  monthly_deduction numeric(10,2) NOT NULL,
  status public.advance_status DEFAULT 'pending'::public.advance_status,
  reason text,
  approved_by uuid REFERENCES public.profiles(id),
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.installments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  advance_id uuid NOT NULL REFERENCES public.advances(id) ON DELETE CASCADE,
  due_date date NOT NULL,
  amount numeric(10,2) NOT NULL,
  is_paid boolean DEFAULT false,
  paid_at timestamptz,
  created_at timestamptz DEFAULT now()
);

-- External Deductions
CREATE TABLE IF NOT EXISTS public.external_deductions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  advance_id uuid REFERENCES public.advances(id),
  amount numeric(10,2) NOT NULL,
  reason text NOT NULL,
  deduction_month date NOT NULL,
  created_at timestamptz DEFAULT now()
);

-- Salary Records (Monthly Slips)
CREATE TABLE IF NOT EXISTS public.salary_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  payroll_month date NOT NULL,
  total_orders integer DEFAULT 0,
  base_salary numeric(10,2) DEFAULT 0.00,
  orders_pay numeric(10,2) DEFAULT 0.00,
  bonuses numeric(10,2) DEFAULT 0.00,
  deductions numeric(10,2) DEFAULT 0.00,
  advances_deduction numeric(10,2) DEFAULT 0.00,
  net_salary numeric(10,2) DEFAULT 0.00,
  status public.payroll_status DEFAULT 'draft'::public.payroll_status,
  approved_by uuid REFERENCES public.profiles(id),
  approved_at timestamptz,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE(employee_id, payroll_month)
);

-- Payroll Locks / Month Locks
CREATE TABLE IF NOT EXISTS public.locked_months (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  month date UNIQUE NOT NULL,
  locked_by uuid REFERENCES public.profiles(id),
  locked_at timestamptz DEFAULT now()
);

-- Wallets & Treasury
CREATE TABLE IF NOT EXISTS public.wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid UNIQUE NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  balance numeric(10,2) DEFAULT 0.00,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.treasury_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id uuid REFERENCES public.wallets(id),
  amount numeric(10,2) NOT NULL,
  transaction_type text NOT NULL,
  reference_id text,
  notes text,
  created_at timestamptz DEFAULT now()
);
