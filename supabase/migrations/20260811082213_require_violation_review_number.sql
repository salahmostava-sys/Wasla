BEGIN;

ALTER TABLE public.violation_review_queue
  ALTER COLUMN violation_number SET NOT NULL;

ALTER TABLE public.violation_review_queue
  ADD CONSTRAINT violation_review_queue_number_not_blank
  CHECK (btrim(violation_number) <> '');

-- Existing pending rows predate RTL-aware plate matching. Use the most recent
-- assignment covering the violation date when overlapping history exists.
UPDATE public.violation_review_queue AS review
SET assigned_employee_id = matched.employee_id,
    assignment_source = 'plate',
    updated_at = now()
FROM (
  SELECT DISTINCT ON (review_inner.id)
    review_inner.id AS review_id,
    assignment.employee_id
  FROM public.violation_review_queue AS review_inner
  JOIN public.vehicle_assignments AS assignment
    ON assignment.start_date <= review_inner.incident_date
   AND (assignment.end_date IS NULL OR assignment.end_date >= review_inner.incident_date)
  JOIN public.vehicles AS vehicle ON vehicle.id = assignment.vehicle_id
  WHERE review_inner.assigned_employee_id IS NULL
    AND review_inner.status = 'pending'
    AND review_inner.violation_plate_number IS NOT NULL
    AND (
      regexp_replace(upper(btrim(vehicle.plate_number)), '\s+', '', 'g') =
        regexp_replace(upper(btrim(review_inner.violation_plate_number)), '\s+', '', 'g')
      OR (
        SELECT string_agg(token, '' ORDER BY ordinal DESC)
        FROM regexp_split_to_table(upper(btrim(vehicle.plate_number)), '\s+')
          WITH ORDINALITY AS plate_part(token, ordinal)
      ) = regexp_replace(upper(btrim(review_inner.violation_plate_number)), '\s+', '', 'g')
    )
  ORDER BY review_inner.id, assignment.start_date DESC
) AS matched
WHERE review.id = matched.review_id;

NOTIFY pgrst, 'reload schema';

COMMIT;
