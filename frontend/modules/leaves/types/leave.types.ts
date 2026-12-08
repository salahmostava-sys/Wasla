export type {
  LeaveSource,
  LeaveRequestStatus,
  LeaveTypeRow,
  LeavePolicyRow,
  PublicHolidayRow,
  LeaveLedgerEntry,
  LeaveBalance,
  FlightTicketRequestStatus,
  LeaveRequestRow,
  OpeningBalanceInput,
  LeaveRequestInput,
  LeaveTravelDetailsInput,
} from '@services/types/leave';

/** Pure presentation callback; calculations do not depend on the active UI language. */
export type LeaveTranslator = (key: string, values?: Record<string, string | number>) => string;
