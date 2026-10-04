SET statement_timeout='5s';
DO $$ BEGIN
  BEGIN
    INSERT INTO public.daily_orders(employee_id,app_id,date,orders_count) VALUES
      ('84000000-0000-0000-0000-000000000001','85000000-0000-0000-0000-000000000001','2026-11-01',1);
    RAISE EXCEPTION 'A concurrently locked month accepted a write';
  EXCEPTION WHEN check_violation THEN
    PERFORM public.test_check(true,'concurrent month locking rejects a waiting order write');
  END;
END $$;
