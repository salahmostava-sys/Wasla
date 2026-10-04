-- Disposable fixture only: run with order_month_concurrent_write.sql in two connections.
BEGIN;
INSERT INTO public.locked_months(month_year) VALUES ('2026-11');
SELECT pg_sleep(1);
COMMIT;
