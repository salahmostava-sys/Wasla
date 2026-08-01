export async function readRiderDailyRows(adminClient, request) {
  const { data: riderRows, error } = await adminClient.rpc('rider_daily_notification_rows', {
    p_month_year: request.monthYear,
    p_date: request.date,
    p_employee_ids: request.employeeIds,
  });
  if (error) throw new Error(error.message);
  return Array.isArray(riderRows) ? riderRows : [];
}
