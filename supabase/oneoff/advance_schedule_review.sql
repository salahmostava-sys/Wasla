-- Review candidates only. Historical payroll may already contain deductions;
-- never regenerate these schedules automatically from this result.
BEGIN READ ONLY;
WITH schedules AS (
  SELECT a.id AS advance_id, a.employee_id, a.amount, a.total_installments,
    a.first_deduction_month, a.status, a.is_written_off,
    count(ai.id) AS installment_count,
    coalesce(sum(ai.amount), 0) AS scheduled_amount,
    coalesce(sum(ai.amount) FILTER (WHERE ai.status = 'deducted'), 0) AS deducted_amount,
    coalesce(sum(ai.amount) FILTER (WHERE ai.status = 'deferred'), 0) AS deferred_amount,
    coalesce(bool_or(ai.amount <= 0 OR ai.month_year !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'), false) AS invalid_installment,
    count(ai.id) > count(DISTINCT ai.month_year) AS repeated_month,
    EXISTS (SELECT 1 FROM public.salary_records sr WHERE sr.employee_id = a.employee_id
      AND sr.month_year >= a.first_deduction_month) AS has_payroll_history
  FROM public.advances a
  LEFT JOIN public.advance_installments ai ON ai.advance_id = a.id
  GROUP BY a.id
)
SELECT *, CASE
  WHEN installment_count = 0 THEN 'missing_schedule'
  WHEN invalid_installment THEN 'invalid_installment'
  WHEN scheduled_amount <> amount THEN 'amount_mismatch'
  WHEN installment_count <> total_installments THEN 'count_mismatch'
  WHEN repeated_month THEN 'review_repeated_month'
END AS review_reason
FROM schedules
WHERE installment_count = 0 OR invalid_installment OR scheduled_amount <> amount
  OR installment_count <> total_installments OR repeated_month
ORDER BY advance_id;
ROLLBACK;
