/**
 * Type surface for the Employees module.
 *
 * Types only — runtime column definitions live in `lib/employeeColumns.ts`,
 * date helpers in `lib/employeeDates.ts`, and row helpers in
 * `lib/employeeUtils.ts` (review finding 3.2).
 */

export type Employee = {
  id: string;
  name: string;
  name_en?: string | null;
  job_title?: string | null;
  phone?: string | null;
  email?: string | null;
  national_id?: string | null;
  bank_account_number?: string | null;
  iban?: string | null;
  city?: string | null;
  cities?: string[] | null;
  join_date?: string | null;
  birth_date?: string | null;
  residency_expiry?: string | null;
  health_insurance_expiry?: string | null;
  probation_end_date?: string | null;
  license_status?: string | null;
  license_expiry?: string | null;
  sponsorship_status?: string | null;
  id_photo_url?: string | null;
  iqama_photo_url?: string | null;
  license_photo_url?: string | null;
  personal_photo_url?: string | null;
  status: string;
  salary_type: string;
  base_salary: number;
  qiwa_contract_value?: number | null;
  qiwa_basic_salary?: number | null;
  qiwa_housing_allowance?: number | null;
  qiwa_transport_allowance?: number | null;
  qiwa_other_cash_allowances?: number | null;
  nationality?: string | null;
  preferred_language?: string | null;
  commercial_record?: string | null;
  platform_apps?: Array<{ id: string; name: string; brand_color?: string | null }> | null;
};

export type SortDir = 'asc' | 'desc' | null;

export type SortField = keyof Employee | 'days_residency' | 'residency_status';
export type EmployeeStatusFilter = 'all' | 'active' | 'inactive' | 'ended';

export type UploadReport = {
  totalProcessed: number;
  successfulRows: number;
  failedRows: number;
  errors: Array<{ rowIndex: number; issue: string }>;
};

export type UploadLiveStats = {
  processedNames: number;
  totalNames: number;
  currentName: string;
};

export type { ColKey, ColumnDef } from '@modules/employees/lib/employeeColumns';
