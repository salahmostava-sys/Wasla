BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SET search_path = public, extensions;
SELECT plan(31);

SELECT ok(NOT has_function_privilege('anon', 'public.register_wasla_data_gateway(text)', 'EXECUTE'), 'anonymous callers cannot register a key');
SELECT ok(NOT has_function_privilege('authenticated', 'public.register_wasla_data_gateway(text)', 'EXECUTE'), 'users cannot rotate the key');
SELECT ok(has_function_privilege('service_role', 'public.register_wasla_data_gateway(text)', 'EXECUTE'), 'server can register its key');
SELECT ok(NOT has_function_privilege('authenticated', 'public.set_wasla_data_gateway_enabled(boolean)', 'EXECUTE'), 'users cannot disable enforcement');
SELECT ok(NOT has_function_privilege('anon', 'public.set_wasla_data_gateway_enabled(boolean)', 'EXECUTE'), 'anonymous callers cannot disable enforcement');
SELECT ok(NOT has_table_privilege('authenticated', 'private.wasla_data_gateway', 'SELECT'), 'users cannot read the key hash');
SELECT ok(NOT has_table_privilege('anon', 'private.wasla_data_gateway', 'UPDATE'), 'anonymous callers cannot change gateway state');
SELECT ok(NOT has_function_privilege('authenticated', 'public.reserve_api_ingress_permits(text)', 'EXECUTE'), 'users cannot reserve or reset shared credits');
SELECT ok(has_function_privilege('service_role', 'public.reserve_api_ingress_permits(text)', 'EXECUTE'), 'server can reserve shared credits');
SELECT throws_ok($$SELECT * FROM public.reserve_api_ingress_permits('invalid')$$, 'P0001', 'Invalid ingress subject', 'reservation subject is validated');
DO $$ BEGIN
  FOR i IN 1..120 LOOP PERFORM public.reserve_api_ingress_permits(repeat('c', 64)); END LOOP;
END; $$;
SELECT is((SELECT request_count FROM public.edge_rate_limits WHERE key = 'api_ingress_' || repeat('c', 64)), 600, '120 reservations account for 600 admissions');
SELECT is((SELECT allowed FROM public.reserve_api_ingress_permits(repeat('c', 64))), false, 'reservation cannot exceed the 600/minute quota');
SELECT allowed, remaining, reset_at FROM public.enforce_rate_limit('api_ingress_' || repeat('d', 64), 600, 60);
DO $$ BEGIN
  FOR i IN 1..119 LOOP PERFORM public.reserve_api_ingress_permits(repeat('d', 64)); END LOOP;
END; $$;
SELECT is((SELECT allowed FROM public.reserve_api_ingress_permits(repeat('d', 64))), false, 'one-at-a-time callers and reservations use the same quota');
-- A transaction started in the preceding minute may acquire its row lock last.
INSERT INTO public.edge_rate_limits(key, window_start, request_count, updated_at)
VALUES ('api_ingress_' || repeat('e', 64), now() + interval '1 minute', 600, now());
SELECT is((SELECT allowed FROM public.reserve_api_ingress_permits(repeat('e', 64))), false, 'a delayed reservation cannot rewind a newer quota window');

SELECT set_config('request.jwt.claims', '{"role":"authenticated"}', true);
SELECT set_config('request.headers', '{}', true);
SELECT lives_ok('SELECT public.check_wasla_data_gateway()', 'staged migration leaves existing callers operational');
SELECT public.register_wasla_data_gateway(encode(extensions.digest(repeat('a', 64), 'sha256'), 'hex'));
SELECT lives_ok('SELECT public.check_wasla_data_gateway()', 'registration alone does not activate a preview deployment');
SELECT throws_ok($$SELECT public.register_wasla_data_gateway(repeat('b', 64))$$, 'P0001', 'Gateway key rotation requires an operator migration', 'warm instances cannot overwrite another deployment key');
SELECT public.set_wasla_data_gateway_enabled(true);
SELECT throws_ok('SELECT public.check_wasla_data_gateway()', '42501', 'Data API access requires the application gateway', 'direct authenticated access is denied');
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT throws_ok('SELECT public.check_wasla_data_gateway()', '42501', 'Data API access requires the application gateway', 'direct anonymous access is denied');
SELECT set_config('request.headers', '{"authorization":"Bearer service_role","x-wasla-data-gateway":"wrong"}', true);
SELECT throws_ok('SELECT public.check_wasla_data_gateway()', '42501', 'Data API access requires the application gateway', 'spoofed headers cannot claim service-role access');
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"11111111-1111-4111-8111-111111111111"}', true);
SELECT set_config('request.headers', json_build_object('x-wasla-data-gateway', repeat('a', 64))::text, true);
SELECT lives_ok('SELECT public.check_wasla_data_gateway()', 'valid gateway request passes');
SELECT is(auth.uid(), '11111111-1111-4111-8111-111111111111'::uuid, 'gateway preserves the caller identity for RLS');
CREATE TABLE public._gateway_rls_fixture(user_id uuid);
INSERT INTO public._gateway_rls_fixture VALUES
  ('11111111-1111-4111-8111-111111111111'), ('22222222-2222-4222-8222-222222222222');
ALTER TABLE public._gateway_rls_fixture ENABLE ROW LEVEL SECURITY;
CREATE POLICY caller_only ON public._gateway_rls_fixture FOR SELECT TO authenticated USING (user_id = auth.uid());
GRANT SELECT ON public._gateway_rls_fixture TO authenticated;
SET LOCAL ROLE authenticated;
SELECT public.check_wasla_data_gateway();
SELECT is((SELECT count(*) FROM public._gateway_rls_fixture), 1::bigint, 'a valid gateway header does not bypass row-level security');
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SELECT set_config('request.headers', '{}', true);
SELECT lives_ok('SELECT public.check_wasla_data_gateway()', 'verified service-role jobs remain operational');
SELECT public.set_wasla_data_gateway_enabled(false);
SELECT set_config('request.jwt.claims', '{"role":"authenticated"}', true);
SELECT lives_ok('SELECT public.check_wasla_data_gateway()', 'operator can restore direct access for rollback');
SELECT throws_ok($$SELECT public.register_wasla_data_gateway('invalid')$$, 'P0001', 'Invalid gateway key hash', 'malformed key registration is rejected');
INSERT INTO public.edge_rate_limits(key, window_start, updated_at, request_count) VALUES
  ('api_ingress_test_expired', now(), now() - interval '20 minutes', 1),
  ('api_ingress_test_recent', now(), now(), 1),
  ('salary_test_keep', now(), now() - interval '20 minutes', 1);
SELECT private.prune_wasla_ingress_limits();
SELECT is((SELECT count(*) FROM public.edge_rate_limits WHERE key = 'api_ingress_test_expired'), 0::bigint, 'expired ingress counters are removed');
SELECT is((SELECT count(*) FROM public.edge_rate_limits WHERE key = 'api_ingress_test_recent'), 1::bigint, 'current ingress counters are retained');
SELECT is((SELECT count(*) FROM public.edge_rate_limits WHERE key = 'salary_test_keep'), 1::bigint, 'cleanup preserves other endpoint limits');
SELECT ok(NOT has_function_privilege('authenticated', 'private.prune_wasla_ingress_limits()', 'EXECUTE'), 'users cannot clear shared limits');
SELECT public.set_wasla_data_gateway_enabled(true);
SELECT set_config('request.headers', json_build_object('x-wasla-data-gateway', repeat('a', 64))::text, true);
SET LOCAL transaction_read_only = on;
SELECT lives_ok('SELECT public.check_wasla_data_gateway()', 'GET requests can run the configured guard in a read-only transaction');
SELECT finish() AS test_result;
ROLLBACK;
