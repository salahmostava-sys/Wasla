-- A deployed hotfix changed approval persistence to INSERT ... ON CONFLICT.
-- Its unqualified conflict target is ambiguous with RETURNS TABLE variables.
-- Clean rebuilds still use the equivalent UPDATE/INSERT body, so this migration
-- changes only installations that contain the hotfix form.
DO $migration$
DECLARE
  v_definition text := pg_get_functiondef(
    'private.approve_salary_records(jsonb)'::regprocedure
  );
  v_ambiguous_target constant text :=
    'ON CONFLICT (employee_id, month_year) DO UPDATE';
  v_constraint_target constant text :=
    'ON CONFLICT ON CONSTRAINT salary_records_employee_id_month_year_key DO UPDATE';
  v_target_count integer;
BEGIN
  IF position(v_ambiguous_target in v_definition) > 0 THEN
    v_target_count := (
      length(v_definition)
      - length(replace(v_definition, v_ambiguous_target, ''))
    ) / length(v_ambiguous_target);

    IF v_target_count <> 1 THEN
      RAISE EXCEPTION
        'Expected one ambiguous salary conflict target, found %',
        v_target_count;
    END IF;

    EXECUTE replace(
      v_definition,
      v_ambiguous_target,
      v_constraint_target
    );
  ELSIF position(v_constraint_target in v_definition) > 0
    OR position('ON CONFLICT' in v_definition) = 0
  THEN
    NULL;
  ELSE
    RAISE EXCEPTION 'Unexpected salary approval ON CONFLICT form';
  END IF;
END;
$migration$;
