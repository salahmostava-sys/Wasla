-- Disposable local bootstrap repairs only.
-- Restores trigger bindings present in historical migrations through the baseline
-- history coverage cutoff but omitted from baseline function extraction.

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

DROP TRIGGER IF EXISTS on_auth_user_created_assign_role ON auth.users;
CREATE TRIGGER on_auth_user_created_assign_role
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user_role();

DROP TRIGGER IF EXISTS sync_employee_telegram_with_sponsorship_status ON public.employees;
CREATE TRIGGER sync_employee_telegram_with_sponsorship_status
  BEFORE INSERT OR UPDATE OF sponsorship_status
  ON public.employees
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_employee_telegram_with_sponsorship_status();

-- Source: 20260802231023_use_http_conflict_for_salary_approval.sql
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
