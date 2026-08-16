-- ==================================================
-- WASLA BASELINE - 004 FLEET
-- Vehicles, Assignments, Maintenance, Parts, Violations
-- Generated from migration source of truth
-- ==================================================

-- VEHICLES
CREATE TABLE IF NOT EXISTS public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plate_number TEXT UNIQUE NOT NULL,
  type public.vehicle_type NOT NULL DEFAULT 'motorcycle',
  brand TEXT,
  model TEXT,
  year INT,
  insurance_expiry DATE,
  registration_expiry DATE,
  status public.vehicle_status NOT NULL DEFAULT 'active',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  authorization_expiry date,
  plate_number_en TEXT,
  -- Source: 20260318015512_c1513ec8-bda1-4b98-b671-dbf9ae05ce75.sql
  chassis_number TEXT,
  serial_number TEXT,
  has_fuel_chip boolean NOT NULL DEFAULT false,
  rental_start_date DATE           NULL,
  rental_monthly_amount NUMERIC(12, 2) NULL,
  rental_lessor_name TEXT NULL,
  CONSTRAINT vehicles_rental_amount_check CHECK (rental_monthly_amount IS NULL OR rental_monthly_amount >= 0)
);
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;

-- VEHICLE_ASSIGNMENTS
CREATE TABLE IF NOT EXISTS public.vehicle_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date DATE,
  reason TEXT,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  returned_at timestamp with time zone,
  start_at timestamp with time zone
);
ALTER TABLE public.vehicle_assignments ENABLE ROW LEVEL SECURITY;

-- VEHICLE_RENTAL_ASSIGNMENTS
CREATE TABLE IF NOT EXISTS public.vehicle_rental_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  lessor_name text NOT NULL CHECK (btrim(lessor_name) <> ''),
  start_date date NOT NULL,
  end_date date,
  start_at timestamptz,
  returned_at timestamptz,
  notes text,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR end_date >= start_date)
);
ALTER TABLE public.vehicle_rental_assignments ENABLE ROW LEVEL SECURITY;

-- VEHICLE_DOCUMENTS
CREATE TABLE IF NOT EXISTS public.vehicle_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL DEFAULT 'other',
  title TEXT,
  file_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.vehicle_documents ENABLE ROW LEVEL SECURITY;

-- VEHICLE_MILEAGE
CREATE TABLE IF NOT EXISTS public.vehicle_mileage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  month_year text NOT NULL,
  km_total numeric NOT NULL DEFAULT 0,
  fuel_cost numeric NOT NULL DEFAULT 0,
  cost_per_km numeric GENERATED ALWAYS AS ( CASE WHEN km_total > 0 THEN fuel_cost / km_total ELSE NULL END ) STORED,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(employee_id, month_year)
);
ALTER TABLE public.vehicle_mileage ENABLE ROW LEVEL SECURITY;

-- VEHICLE_MILEAGE_DAILY
CREATE TABLE IF NOT EXISTS public.vehicle_mileage_daily (
  id UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  employee_id UUID        NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  date DATE        NOT NULL,
  km_total NUMERIC     NOT NULL DEFAULT 0,
  fuel_cost NUMERIC     NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT vehicle_mileage_daily_employee_date_unique UNIQUE (employee_id, date)
);
ALTER TABLE public.vehicle_mileage_daily ENABLE ROW LEVEL SECURITY;

-- MAINTENANCE_INVOICES
CREATE TABLE IF NOT EXISTS public.maintenance_invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL CHECK (length(btrim(invoice_number)) > 0),
  invoice_date DATE NOT NULL,
  supplier TEXT NOT NULL CHECK (length(btrim(supplier)) > 0),
  attachment_url TEXT NOT NULL CHECK (length(btrim(attachment_url)) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT maintenance_invoices_supplier_number_key UNIQUE (supplier, invoice_number)
);
ALTER TABLE public.maintenance_invoices ENABLE ROW LEVEL SECURITY;

-- SPARE_PARTS (before maintenance_invoice_items.part_id and maintenance_parts.part_id)
CREATE TABLE IF NOT EXISTS public.spare_parts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name_ar TEXT NOT NULL,
  part_number TEXT,
  stock_quantity NUMERIC(10, 2) NOT NULL DEFAULT 0,
  min_stock_alert NUMERIC(10, 2) DEFAULT 5,
  unit TEXT DEFAULT 'قطعة',
  unit_cost NUMERIC(10, 2) NOT NULL DEFAULT 0,
  supplier TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  invoice_number TEXT,
  invoice_date DATE,
  invoice_attachment_url TEXT,
  invoice_id UUID REFERENCES public.maintenance_invoices(id) ON DELETE RESTRICT
);
ALTER TABLE public.spare_parts ENABLE ROW LEVEL SECURITY;

-- MAINTENANCE_INVOICE_ITEMS
CREATE TABLE IF NOT EXISTS public.maintenance_invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.maintenance_invoices(id) on delete cascade,
  spare_part_id uuid unique references public.spare_parts(id) on delete set null,
  item_name text not null check (length(btrim(item_name)) > 0),
  quantity numeric not null check (quantity >= 0),
  unit_cost numeric not null check (unit_cost >= 0),
  created_at timestamptz not null default now()
);
ALTER TABLE public.maintenance_invoice_items ENABLE ROW LEVEL SECURITY;

-- MAINTENANCE_LOGS (before maintenance_parts.maintenance_log_id FK)
CREATE TABLE IF NOT EXISTS public.maintenance_logs ( -- NOSONAR
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id UUID NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  employee_id UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  maintenance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  type TEXT NOT NULL
    CHECK (type IN ( /* NOSONAR */
      '???? ???', '????? ?????', '??????', '??????', '?????', '?????', '????' /* NOSONAR */
    )), /* NOSONAR */
  odometer_reading NUMERIC(10, 0),
  total_cost NUMERIC(10, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT '??????'
    CHECK (status IN ('??????', '?????', '?????')), /* NOSONAR */
  notes TEXT, /* NOSONAR */
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.maintenance_logs ENABLE ROW LEVEL SECURITY;

-- MAINTENANCE_PARTS
CREATE TABLE IF NOT EXISTS public.maintenance_parts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  maintenance_log_id UUID NOT NULL REFERENCES public.maintenance_logs(id) ON DELETE CASCADE, -- NOSONAR
  part_id UUID NOT NULL REFERENCES public.spare_parts(id) ON DELETE RESTRICT,
  quantity_used NUMERIC(10, 2) NOT NULL,
  cost_at_time NUMERIC(10, 2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Source: 20260705000002_prevent_duplicate_maintenance_parts.sql
  CONSTRAINT maintenance_parts_unique_log_part
    UNIQUE (maintenance_log_id, part_id)
);
ALTER TABLE public.maintenance_parts ENABLE ROW LEVEL SECURITY;

-- VIOLATION_REVIEW_QUEUE (transferred_deduction_id FK deferred to 005)
CREATE TABLE IF NOT EXISTS public.violation_review_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Source: 20260811082213_require_violation_review_number.sql
  violation_number text NOT NULL,
  incident_date date NOT NULL,
  violation_time text,
  violation_city text,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  violation_description text,
  violation_plate_number text,
  violation_vehicle_brand text,
  note text,
  assigned_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  assignment_source text CHECK (assignment_source IN ('plate', 'name', 'manual')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'transferred')),
  transferred_deduction_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  charged_lessor_name text,
  -- Source: 20260811143000_rental_violation_charges.sql
  transferred_rental_charge_id uuid,
  UNIQUE (violation_number),
  CONSTRAINT violation_review_queue_number_not_blank CHECK (btrim(violation_number) <> ''),
  CONSTRAINT violation_review_queue_single_charged_party
    CHECK (assigned_employee_id IS NULL OR charged_lessor_name IS NULL)
);
ALTER TABLE public.violation_review_queue ENABLE ROW LEVEL SECURITY;

-- RENTAL_VIOLATION_CHARGES
CREATE TABLE IF NOT EXISTS public.rental_violation_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  violation_number text,
  incident_date date NOT NULL,
  violation_time text,
  violation_city text,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  violation_description text,
  violation_plate_number text,
  violation_vehicle_brand text,
  note text,
  lessor_name text NOT NULL CHECK (btrim(lessor_name) <> ''),
  vehicle_id uuid REFERENCES public.vehicles(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'due' CHECK (status IN ('due', 'invoiced', 'settled')),
  settled_at timestamptz,
  source_review_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (violation_number)
);
ALTER TABLE public.rental_violation_charges ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.violation_review_queue
  ADD CONSTRAINT violation_review_queue_transferred_rental_charge_id_fkey
  FOREIGN KEY (transferred_rental_charge_id)
  REFERENCES public.rental_violation_charges(id) ON DELETE SET NULL;

