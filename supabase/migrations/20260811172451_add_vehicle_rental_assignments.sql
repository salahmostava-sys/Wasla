BEGIN;

-- A rental is a time-bounded handover of a vehicle, not a mutable attribute of
-- the vehicle itself. Violations use this history to find who held the vehicle.
CREATE TABLE public.vehicle_rental_assignments (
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

CREATE INDEX vehicle_rental_assignments_vehicle_dates_idx
  ON public.vehicle_rental_assignments (vehicle_id, start_date, end_date);

ALTER TABLE public.vehicle_rental_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vehicle_rental_assignments FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.vehicle_rental_assignments TO authenticated, service_role;

CREATE POLICY vehicle_rental_assignments_select ON public.vehicle_rental_assignments
  FOR SELECT TO authenticated USING (public.is_active_user(auth.uid()));
CREATE POLICY vehicle_rental_assignments_write ON public.vehicle_rental_assignments
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'operations'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'operations'));

-- A vehicle has exactly one custodian at a time. This database guard covers
-- concurrent requests and direct API writes, not only the page's dropdown.
CREATE OR REPLACE FUNCTION public.prevent_overlapping_vehicle_custody()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  overlap_exists boolean;
BEGIN
  IF TG_TABLE_NAME = 'vehicle_assignments' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.vehicle_assignments a
      WHERE a.vehicle_id = NEW.vehicle_id AND a.id <> NEW.id
        AND a.start_date <= coalesce(NEW.end_date, 'infinity'::date)
        AND coalesce(a.end_date, 'infinity'::date) >= NEW.start_date
      UNION ALL
      SELECT 1 FROM public.vehicle_rental_assignments r
      WHERE r.vehicle_id = NEW.vehicle_id
        AND r.start_date <= coalesce(NEW.end_date, 'infinity'::date)
        AND coalesce(r.end_date, 'infinity'::date) >= NEW.start_date
    ) INTO overlap_exists;
  ELSE
    SELECT EXISTS (
      SELECT 1 FROM public.vehicle_rental_assignments r
      WHERE r.vehicle_id = NEW.vehicle_id AND r.id <> NEW.id
        AND r.start_date <= coalesce(NEW.end_date, 'infinity'::date)
        AND coalesce(r.end_date, 'infinity'::date) >= NEW.start_date
      UNION ALL
      SELECT 1 FROM public.vehicle_assignments a
      WHERE a.vehicle_id = NEW.vehicle_id
        AND a.start_date <= coalesce(NEW.end_date, 'infinity'::date)
        AND coalesce(a.end_date, 'infinity'::date) >= NEW.start_date
    ) INTO overlap_exists;
  END IF;
  IF overlap_exists THEN RAISE EXCEPTION 'Vehicle already has a custodian during this period' USING ERRCODE = '23P01'; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER prevent_overlapping_employee_vehicle_assignments
  BEFORE INSERT OR UPDATE OF vehicle_id, start_date, end_date ON public.vehicle_assignments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_overlapping_vehicle_custody();
CREATE TRIGGER prevent_overlapping_rental_vehicle_assignments
  BEFORE INSERT OR UPDATE OF vehicle_id, start_date, end_date ON public.vehicle_rental_assignments
  FOR EACH ROW EXECUTE FUNCTION public.prevent_overlapping_vehicle_custody();

-- Preserve existing open rental data as the first history row. A closed rental
-- must be recorded from the distribution page so dates remain auditable.
INSERT INTO public.vehicle_rental_assignments (vehicle_id, lessor_name, start_date, notes)
SELECT id, rental_lessor_name, rental_start_date, notes
FROM public.vehicles
WHERE status = 'rental'
  AND rental_start_date IS NOT NULL
  AND btrim(coalesce(rental_lessor_name, '')) <> ''
  AND NOT EXISTS (
    SELECT 1 FROM public.vehicle_assignments assignment
    WHERE assignment.vehicle_id = vehicles.id
      AND assignment.start_date <= current_date
      AND (assignment.end_date IS NULL OR assignment.end_date >= current_date)
  );

-- The final database write resolves the vehicle from the same historical rental
-- interval as the review screen; it never relies on the vehicle's current status.
CREATE OR REPLACE FUNCTION public.find_rental_vehicle_for_violation(p_plate text, p_incident_date date)
RETURNS uuid LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog, public AS $$
  SELECT rental.vehicle_id
  FROM public.vehicle_rental_assignments rental
  JOIN public.vehicles vehicle ON vehicle.id = rental.vehicle_id
  WHERE rental.start_date <= p_incident_date
    AND (rental.end_date IS NULL OR rental.end_date >= p_incident_date)
    AND (
      regexp_replace(upper(coalesce(vehicle.plate_number, '')), '\s+', '', 'g') = regexp_replace(upper(coalesce(p_plate, '')), '\s+', '', 'g')
      OR regexp_replace(upper(coalesce(vehicle.plate_number_en, '')), '\s+', '', 'g') = regexp_replace(upper(coalesce(p_plate, '')), '\s+', '', 'g')
    )
  ORDER BY rental.start_date DESC
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.find_rental_vehicle_for_violation(text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.find_rental_vehicle_for_violation(text, date) TO authenticated, service_role;

COMMIT;
