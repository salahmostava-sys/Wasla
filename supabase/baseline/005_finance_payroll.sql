-- ==================================================
-- WASLA BASELINE - 005 FINANCE & PAYROLL
-- Salary, Advances, Deductions, Schemes, Treasury, Leave
-- Generated from migration source of truth
-- ==================================================

-- SALARY_SCHEMES
CREATE TABLE IF NOT EXISTS public.salary_schemes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  name_en TEXT,
  target_orders INT,
  target_bonus NUMERIC(10,2),
  status public.scheme_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  scheme_type TEXT NOT NULL DEFAULT 'order_based',
  monthly_amount NUMERIC DEFAULT NULL,
  CONSTRAINT salary_schemes_scheme_type_check CHECK (scheme_type IN ('order_based', 'fixed_monthly'))
);
ALTER TABLE public.salary_schemes ENABLE ROW LEVEL SECURITY;

-- SALARY_SCHEME_TIERS
CREATE TABLE IF NOT EXISTS public.salary_scheme_tiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scheme_id UUID NOT NULL REFERENCES public.salary_schemes(id) ON DELETE CASCADE,
  tier_order INT NOT NULL DEFAULT 1,
  from_orders INT NOT NULL DEFAULT 0,
  to_orders INT,
  price_per_order NUMERIC(10,2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  tier_type TEXT NOT NULL DEFAULT 'total_multiplier',
  -- Source: 20260318074211_ce2d15d2-a550-4026-889a-c46208c3b4d1.sql
  incremental_threshold INTEGER,
  incremental_price NUMERIC,
  CONSTRAINT salary_scheme_tiers_tier_type_check
    CHECK (tier_type IN ('total_multiplier', 'fixed_amount', 'base_plus_incremental', 'per_order_band'))
);
ALTER TABLE public.salary_scheme_tiers ENABLE ROW LEVEL SECURITY;

-- SALARY_TIERS
CREATE TABLE IF NOT EXISTS public.salary_tiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id UUID NOT NULL REFERENCES public.apps(id) ON DELETE CASCADE,
  min_orders INTEGER NOT NULL DEFAULT 0,
  max_orders INTEGER,
  tier_type TEXT NOT NULL DEFAULT 'per_order', -- NOSONAR
  rate_per_order NUMERIC(10,2),
  fixed_amount NUMERIC(10,2),
  extra_rate NUMERIC(10,2),
  priority INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (tier_type IN ('per_order', 'fixed', 'hybrid')),
  CONSTRAINT salary_tiers_range_chk CHECK (max_orders IS NULL OR max_orders >= min_orders),
  CONSTRAINT salary_tiers_payload_chk CHECK ( (tier_type = 'per_order' AND rate_per_order IS NOT NULL) OR (tier_type = 'fixed' AND fixed_amount IS NOT NULL) OR (tier_type = 'hybrid' AND fixed_amount IS NOT NULL AND extra_rate IS NOT NULL) )
);
ALTER TABLE public.salary_tiers ENABLE ROW LEVEL SECURITY;

-- PRICING_RULES
CREATE TABLE IF NOT EXISTS public.pricing_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id UUID NOT NULL REFERENCES public.apps(id) ON DELETE CASCADE,
  min_orders INTEGER NOT NULL DEFAULT 0,
  max_orders INTEGER,
  rule_type TEXT NOT NULL DEFAULT 'per_order', -- NOSONAR
  rate_per_order NUMERIC(10,2),
  fixed_salary NUMERIC(10,2),
  bonus_target_orders INTEGER,
  bonus_amount NUMERIC(10,2),
  is_active BOOLEAN NOT NULL DEFAULT true,
  priority INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (rule_type IN ('per_order', 'fixed', 'hybrid')),
  CONSTRAINT pricing_rules_order_range_chk CHECK ( max_orders IS NULL OR max_orders >= min_orders ),
  CONSTRAINT pricing_rules_payload_chk CHECK ( (rule_type = 'per_order' AND rate_per_order IS NOT NULL) OR (rule_type = 'fixed' AND fixed_salary IS NOT NULL) OR (rule_type = 'hybrid' AND rate_per_order IS NOT NULL AND fixed_salary IS NOT NULL) )
);
ALTER TABLE public.pricing_rules ENABLE ROW LEVEL SECURITY;

-- EMPLOYEE_SCHEME
CREATE TABLE IF NOT EXISTS public.employee_scheme (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  scheme_id UUID NOT NULL REFERENCES public.salary_schemes(id),
  assigned_date DATE NOT NULL DEFAULT CURRENT_DATE,
  assigned_by UUID REFERENCES auth.users(id)
);
ALTER TABLE public.employee_scheme ENABLE ROW LEVEL SECURITY;

-- ADVANCES
CREATE TABLE IF NOT EXISTS public.advances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  amount NUMERIC(10,2) NOT NULL,
  disbursement_date DATE NOT NULL DEFAULT CURRENT_DATE,
  total_installments INT NOT NULL DEFAULT 1,
  monthly_amount NUMERIC(10,2) NOT NULL,
  first_deduction_month TEXT NOT NULL,
  note TEXT,
  status public.advance_status NOT NULL DEFAULT 'active',
  approved_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_written_off boolean NOT NULL DEFAULT false,
  -- Source: 20260318013628_09bf19b4-b17d-4b43-bb94-d55ee18d5628.sql
  written_off_at timestamptz,
  written_off_reason text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  attachment_url TEXT
);
ALTER TABLE public.advances ENABLE ROW LEVEL SECURITY;

-- ADVANCE_INSTALLMENTS
CREATE TABLE IF NOT EXISTS public.advance_installments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  advance_id UUID NOT NULL REFERENCES public.advances(id) ON DELETE CASCADE,
  month_year TEXT NOT NULL,
  amount NUMERIC(10,2) NOT NULL,
  status public.installment_status NOT NULL DEFAULT 'pending',
  deducted_at TIMESTAMPTZ,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
ALTER TABLE public.advance_installments ENABLE ROW LEVEL SECURITY;

-- EXTERNAL_DEDUCTIONS
CREATE TABLE IF NOT EXISTS public.external_deductions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  source_app_id UUID REFERENCES public.apps(id),
  type public.deduction_type NOT NULL DEFAULT 'fine',
  amount NUMERIC(10,2) NOT NULL,
  incident_date DATE,
  apply_month TEXT NOT NULL,
  approval_status public.approval_status NOT NULL DEFAULT 'pending',
  note TEXT,
  approved_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  linked_advance_id UUID REFERENCES public.advances(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  violation_number text,
  -- Source: 20260806120000_traffic_violation_detail_columns.sql
  violation_time text,
  violation_city text,
  violation_description text,
  violation_plate_number text,
  violation_vehicle_brand text,
  payment_status text,
  -- Source: 20260811133000_apply_violation_payroll_fields.sql
  CONSTRAINT external_deductions_payment_status_check
    CHECK (payment_status IS NULL OR payment_status IN ('unpaid', 'paid')),
  payroll_note text,
  payment_date date
);
ALTER TABLE public.external_deductions ENABLE ROW LEVEL SECURITY;

-- SALARY_RECORDS
CREATE TABLE IF NOT EXISTS public.salary_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  month_year TEXT NOT NULL,
  base_salary NUMERIC(10,2) NOT NULL DEFAULT 0,
  allowances NUMERIC(10,2) NOT NULL DEFAULT 0,
  attendance_deduction NUMERIC(10,2) NOT NULL DEFAULT 0,
  advance_deduction NUMERIC(10,2) NOT NULL DEFAULT 0,
  external_deduction NUMERIC(10,2) NOT NULL DEFAULT 0,
  manual_deduction NUMERIC(10,2) NOT NULL DEFAULT 0,
  manual_deduction_note TEXT,
  net_salary NUMERIC(10,2) NOT NULL DEFAULT 0,
  is_approved BOOLEAN NOT NULL DEFAULT false,
  approved_by UUID REFERENCES auth.users(id),
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  payment_method text DEFAULT 'cash' NOT NULL,
  -- Source: 20260324193000_erd_foundation_roles_salary_structure.sql
  calc_status TEXT NOT NULL DEFAULT 'calculated'
    CONSTRAINT salary_records_calc_status_check
    CHECK (calc_status IN ('calculated', 'approved', 'paid', 'cancelled')),
  calc_source TEXT NOT NULL DEFAULT 'engine_v1',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  version INTEGER DEFAULT 1 NOT NULL,
  sheet_snapshot JSONB,
  UNIQUE(employee_id, month_year)
);
ALTER TABLE public.salary_records ENABLE ROW LEVEL SECURITY;

-- SALARY_DRAFTS
CREATE TABLE IF NOT EXISTS public.salary_drafts (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  month_year TEXT NOT NULL,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  draft_data JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now() NOT NULL,
  UNIQUE(user_id, month_year, employee_id)
);
ALTER TABLE public.salary_drafts ENABLE ROW LEVEL SECURITY;

-- SALARY_MONTH_SNAPSHOTS
CREATE TABLE IF NOT EXISTS public.salary_month_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  month_year TEXT NOT NULL UNIQUE CHECK (month_year ~ '^\d{4}-\d{2}$'),
  snapshot JSONB NOT NULL DEFAULT '[]'::jsonb,
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  captured_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.salary_month_snapshots ENABLE ROW LEVEL SECURITY;

-- SCHEME_MONTH_SNAPSHOTS
CREATE TABLE IF NOT EXISTS public.scheme_month_snapshots (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  scheme_id uuid NOT NULL REFERENCES public.salary_schemes(id) ON DELETE CASCADE,
  month_year text NOT NULL,
  snapshot jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE(scheme_id, month_year)
);
ALTER TABLE public.scheme_month_snapshots ENABLE ROW LEVEL SECURITY;

-- SALARY_SLIP_TEMPLATES
CREATE TABLE IF NOT EXISTS public.salary_slip_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  header_html TEXT DEFAULT '',
  footer_html TEXT DEFAULT '',
  -- BASELINE_RECOVERY_ARTIFACT: the applied
  -- 20260606000009_index_foreign_keys.sql creates
  -- idx_salary_slip_templates_created_by, and the read-only Production catalog
  -- contains this nullable profile reference. The repository contains no earlier
  -- ADD COLUMN migration, so this prerequisite is recovered for fresh replay;
  -- it is not claimed as migration-proven column-creation history.
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  selected_columns JSONB DEFAULT '[]'::jsonb,
  is_default BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE public.salary_slip_templates ENABLE ROW LEVEL SECURITY;

-- LOCKED_MONTHS
CREATE TABLE IF NOT EXISTS public.locked_months (
  id UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  month_year TEXT        NOT NULL UNIQUE,
  locked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_by UUID        REFERENCES public.profiles(id) ON DELETE SET NULL
);
ALTER TABLE public.locked_months ENABLE ROW LEVEL SECURITY;

-- PL_RECORDS
CREATE TABLE IF NOT EXISTS public.pl_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  month_year TEXT NOT NULL UNIQUE,
  revenue_riders NUMERIC(10,2) NOT NULL DEFAULT 0,
  revenue_other NUMERIC(10,2) NOT NULL DEFAULT 0,
  cost_salaries NUMERIC(10,2) NOT NULL DEFAULT 0,
  cost_vehicles NUMERIC(10,2) NOT NULL DEFAULT 0,
  cost_deductions NUMERIC(10,2) NOT NULL DEFAULT 0,
  cost_other NUMERIC(10,2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
ALTER TABLE public.pl_records ENABLE ROW LEVEL SECURITY;

-- FINANCE_TRANSACTIONS
CREATE TABLE IF NOT EXISTS public.finance_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL CHECK (type IN ('revenue', 'expense')),
  category TEXT NOT NULL,
  description TEXT,
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  month_year TEXT NOT NULL,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  is_auto BOOLEAN NOT NULL DEFAULT false,
  reference_type TEXT,
  reference_id UUID,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.finance_transactions ENABLE ROW LEVEL SECURITY;

-- EMPLOYEE_WALLET_TRANSACTIONS
CREATE TABLE IF NOT EXISTS public.employee_wallet_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('collection', 'deposit')),
  amount NUMERIC(10,2) NOT NULL,
  transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.employee_wallet_transactions ENABLE ROW LEVEL SECURITY;

-- TREASURY_CATEGORIES
CREATE TABLE IF NOT EXISTS public.treasury_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('expense', 'income')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.treasury_categories ENABLE ROW LEVEL SECURITY;

-- TREASURY_ACCOUNTS
CREATE TABLE IF NOT EXISTS public.treasury_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('bank', 'cash', 'custody')),
  initial_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.treasury_accounts ENABLE ROW LEVEL SECURITY;

-- TREASURY_TRANSACTIONS
CREATE TABLE IF NOT EXISTS public.treasury_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
  account_id UUID NOT NULL REFERENCES public.treasury_accounts(id) ON DELETE RESTRICT,
  category_id UUID REFERENCES public.treasury_categories(id) ON DELETE RESTRICT,
  type TEXT NOT NULL CHECK (type IN ('income', 'expense', 'transfer')),
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  description TEXT,
  attachment_url TEXT,
  transfer_to_account_id UUID REFERENCES public.treasury_accounts(id), -- Only used if type = 'transfer',
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  app_id UUID REFERENCES public.apps(id) ON DELETE SET NULL,
  CONSTRAINT check_treasury_transaction_types CHECK (
    (type IN ('income', 'expense') AND category_id IS NOT NULL AND transfer_to_account_id IS NULL)
    OR
    (type = 'transfer' AND category_id IS NULL AND transfer_to_account_id IS NOT NULL AND account_id != transfer_to_account_id)
  )
);
ALTER TABLE public.treasury_transactions ENABLE ROW LEVEL SECURITY;

-- LEAVE_TYPES
CREATE TABLE IF NOT EXISTS public.leave_types (
  id uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  code text        NOT NULL UNIQUE,
  name_ar text        NOT NULL,
  name_en text,
  is_paid boolean     NOT NULL DEFAULT true,
  affects_balance boolean     NOT NULL DEFAULT false,
  requires_attachment boolean     NOT NULL DEFAULT false,
  max_days_per_year numeric(6,2),
  is_active boolean     NOT NULL DEFAULT true,
  sort_order integer     NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.leave_types ENABLE ROW LEVEL SECURITY;

-- LEAVE_POLICIES
CREATE TABLE IF NOT EXISTS public.leave_policies (
  id uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name text        NOT NULL,
  days_before_threshold numeric(6,2) NOT NULL DEFAULT 21,
  days_after_threshold numeric(6,2) NOT NULL DEFAULT 30,
  seniority_threshold_years integer      NOT NULL DEFAULT 5,
  max_carryover_days numeric(6,2),
  carryover_expiry_months integer      NOT NULL DEFAULT 12,
  count_weekly_rest boolean      NOT NULL DEFAULT true,
  extend_on_holiday boolean      NOT NULL DEFAULT true,
  is_active boolean      NOT NULL DEFAULT true,
  created_at timestamptz  NOT NULL DEFAULT now(),
  updated_at timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT leave_policies_days_check CHECK (days_before_threshold > 0 AND days_after_threshold >= days_before_threshold),
  CONSTRAINT leave_policies_carryover_check CHECK (max_carryover_days IS NULL OR max_carryover_days >= 0)
);
ALTER TABLE public.leave_policies ENABLE ROW LEVEL SECURITY;

-- LEAVE_LEDGER
CREATE TABLE IF NOT EXISTS public.leave_ledger (
  id uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid         NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  entry_date date         NOT NULL,
  days numeric(6,2) NOT NULL,
  source text         NOT NULL CHECK (source IN (
                             'opening',
                             'accrual',
                             'request',
                             'carryover',
                             'carryover_expiry',
                             'adjustment',
                             'encashment'
                           )),
  ref_id uuid,
  note text,
  created_by uuid         REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz  NOT NULL DEFAULT now()
);
ALTER TABLE public.leave_ledger ENABLE ROW LEVEL SECURITY;

-- LEAVE_REQUESTS
CREATE TABLE IF NOT EXISTS public.leave_requests (
  id uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid         NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_type_id uuid         NOT NULL REFERENCES public.leave_types(id),
  start_date date         NOT NULL,
  end_date date         NOT NULL,
  calendar_days numeric(6,2) NOT NULL,
  holiday_extension_days numeric(6,2) NOT NULL DEFAULT 0,
  deducted_days numeric(6,2) NOT NULL,
  status text         NOT NULL DEFAULT 'pending',
  reason text,
  attachment_url text,
  reviewer_id uuid         REFERENCES auth.users(id) ON DELETE SET NULL,
  review_note text,
  reviewed_at timestamptz,
  created_by uuid         REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz  NOT NULL DEFAULT now(),
  updated_at timestamptz  NOT NULL DEFAULT now(),
  CHECK (status IN ('pending','approved','rejected','cancelled')),
  CONSTRAINT leave_requests_dates_check CHECK (end_date >= start_date),
  CONSTRAINT leave_requests_days_check CHECK (calendar_days > 0 AND deducted_days >= 0 AND holiday_extension_days >= 0)
);
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;

-- LEAVE_REQUESTS_ARCHIVED_20260503
CREATE TABLE IF NOT EXISTS public.leave_requests_archived_20260503 (
  -- Sources: 20260503000000_leave_requests.sql and
  -- 20260810120000_leave_management_system.sql (rename-to-archive lifecycle).
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('annual','sick','emergency','unpaid','other')),
  start_date date NOT NULL,
  end_date date NOT NULL,
  days_count integer NOT NULL CHECK (days_count > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reason text,
  reviewer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  review_note text,
  reviewed_at timestamptz,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT leave_dates_check CHECK (end_date >= start_date)
);

-- PUBLIC_HOLIDAYS
CREATE TABLE IF NOT EXISTS public.public_holidays (
  id uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  name_ar text        NOT NULL,
  start_date date        NOT NULL,
  end_date date        NOT NULL,
  is_active boolean     NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT public_holidays_dates_check CHECK (end_date >= start_date)
);
ALTER TABLE public.public_holidays ENABLE ROW LEVEL SECURITY;

-- HR_PERFORMANCE_REVIEWS
CREATE TABLE IF NOT EXISTS public.hr_performance_reviews (
  id uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid        NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  month_year text        NOT NULL CHECK (month_year ~ '^\d{4}-\d{2}$'),
  reviewer_id uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  attendance_score integer     NOT NULL DEFAULT 5 CHECK (attendance_score BETWEEN 1 AND 10),
  performance_score integer     NOT NULL DEFAULT 5 CHECK (performance_score BETWEEN 1 AND 10),
  behavior_score integer     NOT NULL DEFAULT 5 CHECK (behavior_score BETWEEN 1 AND 10),
  commitment_score integer     NOT NULL DEFAULT 5 CHECK (commitment_score BETWEEN 1 AND 10),
  notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT hr_reviews_unique_employee_month UNIQUE (employee_id, month_year)
);
ALTER TABLE public.hr_performance_reviews ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- TELEGRAM INTEGRATION
-- ============================================================
-- TELEGRAM_SETTINGS
CREATE TABLE IF NOT EXISTS public.telegram_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bot_token TEXT DEFAULT '',
  admin_group_id BIGINT DEFAULT NULL,
  -- Source: 20260727000000_rider_message_template_dated_wording.sql
  rider_message_template TEXT DEFAULT E'📦 *تحديث الطلبات — يوم {DATE}*\nتم تسجيل *{DAILY_ORDERS} طلب* في حسابك.\n📈 إجمالي طلبات الشهر: *{MONTH_TOTAL} طلب*\n🎯 التارجت: *{TARGET} طلب*\n⏳ المتبقي للوصول للتارجت: *{REMAINING} طلب*',
  enabled BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  admin_personal_chat_id BIGINT DEFAULT NULL
);
ALTER TABLE public.telegram_settings ENABLE ROW LEVEL SECURITY;

-- TELEGRAM_NOTIFICATION_LOGS
CREATE TABLE IF NOT EXISTS public.telegram_notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  chat_id BIGINT NOT NULL,
  message_type TEXT NOT NULL DEFAULT 'daily_orders',
  message_text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent',
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  channel text NOT NULL DEFAULT 'telegram',
  -- Source: 20260726011000_telegram_daily_send_idempotency.sql
  notification_date date,
  CONSTRAINT telegram_notification_logs_channel_check CHECK (channel = 'telegram')
);
ALTER TABLE public.telegram_notification_logs ENABLE ROW LEVEL SECURITY;

-- TELEGRAM_BOT_ACTIVITY
CREATE TABLE IF NOT EXISTS public.telegram_bot_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  update_id bigint NOT NULL UNIQUE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  telegram_chat_id bigint NOT NULL,
  action text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT telegram_bot_activity_action_check CHECK (char_length(btrim(action)) BETWEEN 1 AND 64)
);
ALTER TABLE public.telegram_bot_activity ENABLE ROW LEVEL SECURITY;

-- TELEGRAM_RIDER_REQUESTS
CREATE TABLE IF NOT EXISTS public.telegram_rider_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,
  request_type text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  requested_date date,
  description text NOT NULL,
  telegram_chat_id bigint NOT NULL,
  telegram_message_id bigint NOT NULL,
  telegram_photo_file_id text,
  resolution_note text,
  resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  new_iban text,
  -- Final definitions from 20260801144500_telegram_rider_iban_review_ranking.sql.
  CONSTRAINT telegram_rider_requests_type_check
    CHECK (request_type IN ('attendance_correction', 'vehicle_fault', 'iban_update')),
  CONSTRAINT telegram_rider_requests_shape_check CHECK (
    (
      request_type = 'attendance_correction'
      AND requested_date IS NOT NULL
      AND vehicle_id IS NULL
      AND telegram_photo_file_id IS NULL
      AND new_iban IS NULL
    )
    OR (
      request_type = 'vehicle_fault'
      AND requested_date IS NULL
      AND vehicle_id IS NOT NULL
      AND telegram_photo_file_id IS NOT NULL
      AND new_iban IS NULL
    )
    OR (
      request_type = 'iban_update'
      AND new_iban IS NOT NULL
      AND char_length(btrim(new_iban)) BETWEEN 24 AND 24
      AND requested_date IS NULL
      AND vehicle_id IS NULL
      AND telegram_photo_file_id IS NULL
    )
  ),
  CONSTRAINT telegram_rider_requests_status_check CHECK (status IN ('pending', 'resolved', 'rejected', 'cancelled')),
  CONSTRAINT telegram_rider_requests_description_check CHECK (char_length(btrim(description)) BETWEEN 3 AND 1000),
  CONSTRAINT telegram_rider_requests_resolution_check CHECK ( (status = 'pending' AND resolved_at IS NULL AND resolved_by IS NULL) OR (status IN ('resolved', 'rejected', 'cancelled') AND resolved_at IS NOT NULL) ),
  CONSTRAINT telegram_rider_requests_telegram_message_unique UNIQUE (telegram_chat_id, telegram_message_id, request_type)
);
ALTER TABLE public.telegram_rider_requests ENABLE ROW LEVEL SECURITY;

-- TELEGRAM_VIOLATION_ACKNOWLEDGEMENTS
CREATE TABLE IF NOT EXISTS public.telegram_violation_acknowledgements (
  violation_id uuid NOT NULL REFERENCES public.external_deductions(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  acknowledged_at timestamptz NOT NULL DEFAULT now(),
  telegram_chat_id bigint NOT NULL,
  telegram_message_id bigint,
  PRIMARY KEY (violation_id, employee_id)
);
ALTER TABLE public.telegram_violation_acknowledgements ENABLE ROW LEVEL SECURITY;

-- TELEGRAM_PENDING_FUEL_IMPORTS
CREATE TABLE IF NOT EXISTS public.telegram_pending_fuel_imports (
  telegram_chat_id bigint PRIMARY KEY,
  metric text NOT NULL,
  year int NOT NULL,
  month int NOT NULL,
  day int,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CONSTRAINT telegram_pending_fuel_imports_metric_check CHECK (metric IN ('km', 'fuel')),
  CONSTRAINT telegram_pending_fuel_imports_month_check CHECK (month BETWEEN 1 AND 12),
  CONSTRAINT telegram_pending_fuel_imports_day_check CHECK (day IS NULL OR day BETWEEN 1 AND 31)
);
ALTER TABLE public.telegram_pending_fuel_imports ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- DEFERRED FOREIGN KEYS (cross-file dependencies)
-- ============================================================

ALTER TABLE public.apps
  ADD CONSTRAINT apps_scheme_id_fkey
  FOREIGN KEY (scheme_id) REFERENCES public.salary_schemes(id) ON DELETE SET NULL;

ALTER TABLE public.violation_review_queue
  ADD CONSTRAINT violation_review_queue_transferred_deduction_id_fkey
  FOREIGN KEY (transferred_deduction_id) REFERENCES public.external_deductions(id) ON DELETE SET NULL;

