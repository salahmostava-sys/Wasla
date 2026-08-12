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

-- Fuel Logs
CREATE TABLE IF NOT EXISTS public.fuel_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  employee_id uuid REFERENCES public.employees(id),
  refuel_date timestamptz NOT NULL DEFAULT now(),
  fuel_type public.fuel_type DEFAULT 'gasoline_91'::public.fuel_type,
  liters numeric(8,2) NOT NULL,
  cost numeric(10,2) NOT NULL,
  mileage integer NOT NULL,
  receipt_url text,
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

-- Traffic Violations
CREATE TABLE IF NOT EXISTS public.traffic_violations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  violation_number text UNIQUE NOT NULL,
  vehicle_id uuid REFERENCES public.vehicles(id),
  employee_id uuid REFERENCES public.employees(id),
  violation_date timestamptz NOT NULL,
  amount numeric(10,2) NOT NULL,
  violation_type text,
  location text,
  is_deducted boolean DEFAULT false,
  payment_date date,
  created_at timestamptz DEFAULT now()
);
