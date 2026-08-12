-- ==================================================
-- WASLA BASELINE - 001 CORE SCHEMA
-- Core Extensions, Custom Enums, Infrastructure & System Tables
-- ==================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- Custom Enums
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('admin', 'hr', 'operations', 'finance', 'supervisor', 'rider', 'viewer');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.app_type AS ENUM ('hungerstation', 'jahez', 'toyou', 'ninja', 'keeta', 'other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.employee_status AS ENUM ('active', 'inactive', 'on_leave', 'terminated', 'absconded');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.vehicle_status AS ENUM ('available', 'assigned', 'maintenance', 'out_of_service');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.fuel_type AS ENUM ('gasoline_91', 'gasoline_95', 'diesel');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.maintenance_status AS ENUM ('pending', 'in_progress', 'completed', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.leave_type AS ENUM ('annual', 'sick', 'emergency', 'unpaid');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.leave_status AS ENUM ('pending', 'approved', 'rejected', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.advance_status AS ENUM ('pending', 'approved', 'rejected', 'paid', 'deducted', 'active');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.installment_status AS ENUM ('pending', 'paid', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.deduction_type AS ENUM ('fine', 'advance', 'other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.approval_status AS ENUM ('pending', 'approved', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.shift_type AS ENUM ('morning', 'evening', 'full_day', 'hybrid');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.city_enum AS ENUM ('riyadh', 'jeddah', 'dammam', 'khobar', 'mecca', 'medina', 'other');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 1. System Settings
CREATE TABLE IF NOT EXISTS public.system_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text UNIQUE NOT NULL,
  value jsonb NOT NULL,
  description text,
  updated_at timestamptz DEFAULT now(),
  updated_by uuid
);

-- 2. Telegram Settings
CREATE TABLE IF NOT EXISTS public.telegram_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bot_token text,
  channel_id text,
  admin_personal_chat_id text,
  is_enabled boolean DEFAULT false,
  updated_at timestamptz DEFAULT now()
);

-- 3. Audit Log
CREATE TABLE IF NOT EXISTS public.audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  table_name text NOT NULL,
  record_id text NOT NULL,
  action text NOT NULL,
  old_data jsonb,
  new_data jsonb,
  performed_by uuid,
  created_at timestamptz DEFAULT now()
);

-- 4. Admin Action Log (Singular)
CREATE TABLE IF NOT EXISTS public.admin_action_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action_type text NOT NULL,
  target_resource text NOT NULL,
  details jsonb,
  performed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now()
);

-- 5. Attendance Status Configs
CREATE TABLE IF NOT EXISTS public.attendance_status_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status_code text UNIQUE NOT NULL,
  display_name_ar text NOT NULL,
  display_name_en text NOT NULL,
  is_deductible boolean DEFAULT false,
  deduction_multiplier numeric DEFAULT 1.0,
  created_at timestamptz DEFAULT now()
);

-- 6. Trade Registers
CREATE TABLE IF NOT EXISTS public.trade_registers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cr_number text UNIQUE NOT NULL,
  entity_name text NOT NULL,
  created_at timestamptz DEFAULT now()
);

-- 7. Edge Rate Limits
CREATE TABLE IF NOT EXISTS public.edge_rate_limits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier text NOT NULL,
  endpoint text NOT NULL,
  request_count integer DEFAULT 1,
  window_start timestamptz DEFAULT now(),
  UNIQUE(identifier, endpoint)
);

-- 8. Order Import Batches
CREATE TABLE IF NOT EXISTS public.order_import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_name text NOT NULL,
  uploaded_by uuid REFERENCES auth.users(id),
  total_records integer DEFAULT 0,
  status text DEFAULT 'completed',
  created_at timestamptz DEFAULT now()
);
