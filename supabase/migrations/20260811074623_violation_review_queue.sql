BEGIN;

CREATE TABLE public.violation_review_queue (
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
  assigned_employee_id uuid REFERENCES public.employees(id) ON DELETE SET NULL,
  assignment_source text CHECK (assignment_source IN ('plate', 'name', 'manual')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'transferred')),
  transferred_deduction_id uuid REFERENCES public.external_deductions(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (violation_number)
);

CREATE INDEX violation_review_queue_status_created_idx
  ON public.violation_review_queue (status, created_at DESC);

ALTER TABLE public.violation_review_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.violation_review_queue FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.violation_review_queue TO authenticated, service_role;

CREATE POLICY violation_review_queue_select ON public.violation_review_queue
  FOR SELECT TO authenticated
  USING (public.is_internal_user() AND public.has_permission('violation_resolver', 'view'));

CREATE POLICY violation_review_queue_insert ON public.violation_review_queue
  FOR INSERT TO authenticated
  WITH CHECK (public.is_internal_user() AND public.has_permission('violation_resolver', 'write'));

CREATE POLICY violation_review_queue_update ON public.violation_review_queue
  FOR UPDATE TO authenticated
  USING (public.is_internal_user() AND public.has_permission('violation_resolver', 'write'))
  WITH CHECK (public.is_internal_user() AND public.has_permission('violation_resolver', 'write'));

CREATE POLICY violation_review_queue_delete ON public.violation_review_queue
  FOR DELETE TO authenticated
  USING (
    public.is_internal_user()
    AND (
      public.has_permission('violation_resolver', 'delete')
      OR public.has_permission('violation_resolver', 'write')
    )
  );

CREATE OR REPLACE FUNCTION public.transfer_assigned_violation_reviews(p_review_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  review_row public.violation_review_queue%ROWTYPE;
  deduction_id uuid;
  transferred_count integer := 0;
BEGIN
  FOR review_row IN
    SELECT *
    FROM public.violation_review_queue
    WHERE id = ANY(p_review_ids)
      AND status = 'pending'
      AND assigned_employee_id IS NOT NULL
    FOR UPDATE
  LOOP
    INSERT INTO public.external_deductions (
      employee_id, amount, type, apply_month, incident_date, approval_status, note,
      violation_number, violation_time, violation_city, violation_description,
      violation_plate_number, violation_vehicle_brand
    ) VALUES (
      review_row.assigned_employee_id, review_row.amount, 'fine',
      to_char(review_row.incident_date, 'YYYY-MM'), review_row.incident_date, 'pending', review_row.note,
      review_row.violation_number, review_row.violation_time, review_row.violation_city,
      review_row.violation_description, review_row.violation_plate_number,
      review_row.violation_vehicle_brand
    )
    RETURNING id INTO deduction_id;

    UPDATE public.violation_review_queue
    SET status = 'transferred', transferred_deduction_id = deduction_id, updated_at = now()
    WHERE id = review_row.id;
    transferred_count := transferred_count + 1;
  END LOOP;
  RETURN transferred_count;
END;
$$;

REVOKE ALL ON FUNCTION public.transfer_assigned_violation_reviews(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transfer_assigned_violation_reviews(uuid[]) TO authenticated, service_role;

COMMIT;
