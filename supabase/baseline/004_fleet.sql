-- ==================================================
-- WASLA BASELINE - 004 FLEET
-- Vehicles, Assignments, Fuel, Maintenance & Traffic Violations
-- ==================================================

-- Vehicles Table
CREATE TABLE IF NOT EXISTS public.vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plate_number text UNIQUE NOT NULL,
  make text NOT NULL,
  model text NOT NULL,
  year integer NOT NULL,
  vin text,
  status public.vehicle_status DEFAULT 'available'::public.vehicle_status,
  current_mileage integer DEFAULT 0,
  rental_lessor text,
  is_rental boolean DEFAULT false,
  monthly_rental_rate numeric(10,2) DEFAULT 0.00,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Vehicle Assignments
CREATE TABLE IF NOT EXISTS public.vehicle_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  start_date timestamptz NOT NULL DEFAULT now(),
  end_date timestamptz,
  start_mileage integer NOT NULL,
  end_mileage integer,
  is_active boolean DEFAULT true,
  notes text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vehicle_rental_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  assigned_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vehicle_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  document_type text NOT NULL,
  document_url text NOT NULL,
  expiry_date date,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vehicle_mileage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid REFERENCES public.vehicles(id),
  mileage integer NOT NULL,
  recorded_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vehicle_mileage_daily (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid REFERENCES public.vehicles(id),
  reading_date date NOT NULL,
  mileage integer NOT NULL,
  UNIQUE(vehicle_id, reading_date)
);

CREATE TABLE IF NOT EXISTS public.telegram_pending_fuel_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid REFERENCES public.vehicles(id),
  liters numeric(8,2),
  cost numeric(10,2),
  status text DEFAULT 'pending',
  created_at timestamptz DEFAULT now()
);

-- Maintenance Invoices & Parts
CREATE TABLE IF NOT EXISTS public.maintenance_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number text UNIQUE NOT NULL,
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  vendor_name text NOT NULL,
  invoice_date date NOT NULL,
  total_amount numeric(10,2) NOT NULL,
  invoice_url text,
  notes text,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.maintenance_invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES public.maintenance_invoices(id) ON DELETE CASCADE,
  item_name text NOT NULL,
  quantity integer DEFAULT 1,
  unit_price numeric(10,2) NOT NULL,
  total_price numeric(10,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS public.maintenance_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  invoice_id uuid REFERENCES public.maintenance_invoices(id),
  description text NOT NULL,
  cost numeric(10,2) NOT NULL,
  status public.maintenance_status DEFAULT 'completed'::public.maintenance_status,
  maintenance_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.spare_parts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  part_name text NOT NULL,
  part_number text,
  unit_cost numeric(10,2) NOT NULL,
  quantity_in_stock integer DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.maintenance_parts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  maintenance_log_id uuid REFERENCES public.maintenance_logs(id),
  part_id uuid REFERENCES public.spare_parts(id),
  quantity integer DEFAULT 1
);

-- Violations
CREATE TABLE IF NOT EXISTS public.violation_review_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  violation_number text UNIQUE NOT NULL,
  amount numeric(10,2) NOT NULL,
  status text DEFAULT 'pending',
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.rental_violation_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid REFERENCES public.vehicles(id),
  employee_id uuid REFERENCES public.employees(id),
  charge_amount numeric(10,2) NOT NULL,
  charge_date date NOT NULL,
  created_at timestamptz DEFAULT now()
);
