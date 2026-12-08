import type { calcLeaveDays } from './leaveCalculations';

export function leaveRequestPayload({
  employeeId,
  leaveTypeId,
  startDate,
  endDate,
  breakdown,
  affectsBalance,
  reason,
  includesFlightTicket,
  flightTicketNotes,
  isTravel,
  visaNo,
  visaExpiry,
}: Readonly<{
  employeeId: string;
  leaveTypeId: string;
  startDate: string;
  endDate: string;
  breakdown: ReturnType<typeof calcLeaveDays>;
  affectsBalance: boolean;
  reason: string;
  includesFlightTicket: boolean;
  flightTicketNotes: string;
  isTravel: boolean;
  visaNo: string;
  visaExpiry: string;
}>) {
  return {
    employee_id: employeeId,
    leave_type_id: leaveTypeId,
    start_date: startDate,
    end_date: endDate,
    calendar_days: breakdown.calendarDays,
    holiday_extension_days: breakdown.holidayExtensionDays,
    deducted_days: affectsBalance ? breakdown.deductedDays : 0,
    reason: reason.trim() || null,
    includes_flight_ticket: includesFlightTicket,
    flight_ticket_notes: flightTicketNotes.trim() || null,
    // التأشيرة تخص المسافر وحده: إلغاء «مسافر» يُسقط ما كُتب فيها.
    is_travel: isTravel,
    exit_reentry_visa_no: (isTravel && visaNo.trim()) || null,
    exit_reentry_visa_expiry: (isTravel && visaExpiry) || null,
  };
}
