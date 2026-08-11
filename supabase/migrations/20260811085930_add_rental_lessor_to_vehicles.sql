ALTER TABLE public.vehicles
  ADD COLUMN IF NOT EXISTS rental_lessor_name TEXT NULL;

COMMENT ON COLUMN public.vehicles.rental_lessor_name IS
  'Name of the person or company leasing the vehicle to the business.';
