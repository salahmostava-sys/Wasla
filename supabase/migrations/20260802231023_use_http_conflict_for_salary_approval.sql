-- SQLSTATE 40001 is reserved for serialization failures. PostgREST retries it,
-- so an optimistic-lock conflict can trap one backend in an unbounded loop.
-- Rewrite only deliberate conflict exits while preserving the deployed
-- function bodies, including any compatible hotfixes already applied to them.
DO $migration$
DECLARE
  v_target record;
  v_definition text;
  v_serialization_code constant text := 'USING ERRCODE = ''40001'';';
  v_http_conflict_code constant text := 'USING ERRCODE = ''PT409'';';
  v_conflict_exit_count integer;
BEGIN
  FOR v_target IN
    SELECT *
    FROM (VALUES
      ('private.approve_salary_records(jsonb)'::regprocedure, 2),
      ('private.unapprove_salary_record(uuid,text,integer)'::regprocedure, 1)
    ) AS targets(procedure_id, expected_exit_count)
  LOOP
    v_definition := pg_get_functiondef(v_target.procedure_id);
    v_conflict_exit_count := (
      length(v_definition)
      - length(replace(v_definition, v_serialization_code, ''))
    ) / length(v_serialization_code);

    IF v_conflict_exit_count <> v_target.expected_exit_count THEN
      RAISE EXCEPTION
        'Expected % conflict exits in %, found %',
        v_target.expected_exit_count,
        v_target.procedure_id,
        v_conflict_exit_count;
    END IF;

    EXECUTE replace(
      v_definition,
      v_serialization_code,
      v_http_conflict_code
    );
  END LOOP;
END;
$migration$;
