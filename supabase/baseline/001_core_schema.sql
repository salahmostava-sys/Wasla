-- ==================================================
-- WASLA BASELINE - 001 CORE SCHEMA
-- Types, Enums, and Core Tables
-- Generated from migration source of truth
-- ==================================================

-- ============================================================
-- TYPES / ENUMS
-- ============================================================
CREATE TYPE public.app_role AS ENUM ('admin', 'hr', 'finance', 'operations', 'viewer');
CREATE TYPE public.salary_type AS ENUM ('shift', 'orders');
CREATE TYPE public.employee_status AS ENUM ('active', 'inactive', 'ended');
CREATE TYPE public.attendance_status AS ENUM ('present', 'absent', 'leave', 'sick', 'late');
CREATE TYPE public.vehicle_type AS ENUM ('motorcycle', 'car');
CREATE TYPE public.vehicle_status AS ENUM ('active', 'maintenance', 'inactive', 'breakdown', 'rental', 'ended');
CREATE TYPE public.advance_status AS ENUM ('active', 'completed', 'paused');
CREATE TYPE public.installment_status AS ENUM ('pending', 'deducted', 'deferred');
CREATE TYPE public.deduction_type AS ENUM ('fine', 'return', 'delay', 'accident', 'other');
CREATE TYPE public.approval_status AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE public.maintenance_type AS ENUM ('routine', 'breakdown', 'accident');
CREATE TYPE public.scheme_status AS ENUM ('active', 'archived');
CREATE TYPE public.city_enum AS ENUM ('makkah', 'jeddah');
CREATE TYPE public.license_status_enum AS ENUM ('has_license', 'no_license', 'applied');
CREATE TYPE public.sponsorship_status_enum AS ENUM ('sponsored', 'not_sponsored', 'absconded', 'terminated');

-- ============================================================
-- SCHEMAS
-- ============================================================
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;
COMMENT ON SCHEMA private IS 'Internal implementation schema. It must not be exposed through the Data API.';
