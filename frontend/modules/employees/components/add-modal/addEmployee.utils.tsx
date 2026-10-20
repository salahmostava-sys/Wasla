 
import { differenceInDays, parseISO } from 'date-fns';
import { employeeService } from '@services/employeeService';
import { auditService } from '@services/auditService';
import { validateUploadFile } from '@shared/lib/validation';
import { logError } from '@shared/lib/logger';
import { normalizeEmployeeBankAccount, normalizeEmployeeEmail } from '@shared/lib/employeeContactFormatting';
import { useToast } from '@shared/hooks/use-toast';
import { normalizeEmployeeCities } from '@modules/employees/lib/employeeCity';
import { EmployeeData, ResidencyStatus, STEPS, EMPLOYEE_DOCUMENT_ALLOWED_TYPES, EmployeeDocUploadState } from './addEmployee.types';
import { EmployeeFormValues } from './addEmployee.schema';
import React, { Dispatch, SetStateAction } from 'react';
import { Check } from 'lucide-react';
import { tl } from '@app/i18n/literals';

export function getResidencyStatus(expiry: string, onParseError: (error: unknown) => void): ResidencyStatus | null {
  if (!expiry) return null;
  try {
    const days = differenceInDays(parseISO(expiry), new Date());
    return { days, valid: days >= 0 };
  } catch (error) {
    onParseError(error);
    return null;
  }
}

/** Store empty optional form text as SQL NULL. */
const nullableText = (value: string | null | undefined): string | null => value || null;

/** Preserve numeric zero while treating an unset Qiwa field as SQL NULL. */
const nullableNumber = (value: string | undefined): number | null => (
  value === undefined || value === '' ? null : Number(value)
);

/** Keep the employee's payroll configuration when editing personal details. */
const existingSalary = (employee?: EmployeeData | null) => ({
  salary_type: employee?.salary_type || 'orders',
  base_salary: employee?.base_salary || 0,
});

/** Build the employee write payload without changing optional-field semantics. */
export const buildEmployeePayload = (v: EmployeeFormValues, editEmployee?: EmployeeData | null) => ({
  name: v.name,
  name_en: nullableText(v.name_en),
  job_title: nullableText(v.job_title),
  phone: nullableText(v.phone),
  email: nullableText(normalizeEmployeeEmail(v.email ?? '')),
  national_id: nullableText(v.national_id),
  nationality: nullableText(v.nationality),
  commercial_record: nullableText(v.commercial_record),
  bank_account_number: nullableText(normalizeEmployeeBankAccount(v.bank_account_number ?? '')),
  city: nullableText(v.cities[0]),
  cities: normalizeEmployeeCities(v.cities),
  join_date: nullableText(v.join_date),
  birth_date: nullableText(v.birth_date),
  residency_expiry: nullableText(v.residency_expiry),
  health_insurance_expiry: nullableText(v.health_insurance_expiry),
  license_expiry: nullableText(v.license_expiry),
  probation_end_date: nullableText(v.probation_end_date),
  license_status: v.license_status,
  sponsorship_status: v.sponsorship_status,
  status: v.status,
  ...existingSalary(editEmployee),
  qiwa_contract_value: nullableNumber(v.qiwa_contract_value),
  qiwa_basic_salary: nullableNumber(v.qiwa_basic_salary),
  qiwa_housing_allowance: nullableNumber(v.qiwa_housing_allowance),
  qiwa_transport_allowance: nullableNumber(v.qiwa_transport_allowance),
  qiwa_other_cash_allowances: nullableNumber(v.qiwa_other_cash_allowances),
  preferred_language: v.preferred_language,
  telegram_chat_id: nullableNumber(v.telegram_chat_id),
  telegram_username: nullableText(v.telegram_username),
});

export const upsertEmployeeAndAudit = async (payload: ReturnType<typeof buildEmployeePayload>, isEdit: boolean, editEmployeeId?: string) => {
  if (isEdit && editEmployeeId) {
    await employeeService.updateEmployee(editEmployeeId, payload);
    await auditService.logAdminAction({
      action: 'employees.update',
      table_name: 'employees',
      record_id: editEmployeeId,
      meta: { fields: Object.keys(payload) },
    });
    return editEmployeeId;
  }

  const emp = await employeeService.createEmployee(payload);
  await auditService.logAdminAction({
    action: 'employees.create',
    table_name: 'employees',
    record_id: emp.id,
    meta: { name: payload.name, city: payload.city ?? null },
  });
  return emp.id;
};

type EmployeeDocumentUpload = {
  key: keyof EmployeeDocUploadState;
  file: File | null;
  path: string;
  field: string;
};

type DocumentValidation =
  | { extension: string; error?: never }
  | { extension?: never; error: string };

function validateEmployeeDocument(file: File): DocumentValidation {
  const validation = validateUploadFile(file, {
    allowedTypes: EMPLOYEE_DOCUMENT_ALLOWED_TYPES,
  });
  if (!validation.valid) {
    return { error: 'error' in validation ? validation.error : tl('ملف غير صالح') };
  }

  const extension = (file.name.split('.').pop() || '').toLowerCase();
  return extension
    ? { extension }
    : { error: tl('امتداد الملف غير واضح، الرجاء اختيار ملف بصيغة JPG/PNG/PDF') };
}

async function uploadEmployeeDocumentFile(
  upload: EmployeeDocumentUpload,
  setUploadState: Dispatch<SetStateAction<EmployeeDocUploadState>>,
): Promise<string | null> {
  if (!upload.file) return null;
  setUploadState((current) => ({ ...current, [upload.key]: { status: 'uploading', error: null } }));

  const validation = validateEmployeeDocument(upload.file);
  if (validation.error) {
    setUploadState((current) => ({ ...current, [upload.key]: { status: 'error', error: validation.error } }));
    throw new Error(validation.error);
  }

  const uploaded = await employeeService.uploadEmployeeDocument(`${upload.path}.${validation.extension}`, upload.file);
  if (!uploaded) return null;
  setUploadState((current) => ({ ...current, [upload.key]: { status: 'uploaded', error: null } }));
  return uploaded.path;
}

export async function uploadNewEmployeeDocuments(
  empId: string,
  files: { personal: File | null; id: File | null; license: File | null; iqama?: File | null },
  setUploadState: Dispatch<SetStateAction<EmployeeDocUploadState>>,
): Promise<string[]> {
  const uploads: EmployeeDocumentUpload[] = [
    { key: 'personal' as const, file: files.personal, path: `${empId}/personal_photo`, field: 'personal_photo_url' },
    { key: 'id' as const, file: files.id, path: `${empId}/id_photo`, field: 'id_photo_url' },
    ...(files.iqama ? [{ key: 'iqama' as const, file: files.iqama, path: `${empId}/iqama_photo`, field: 'iqama_photo_url' }] : []),
    { key: 'license' as const, file: files.license, path: `${empId}/license_photo`, field: 'license_photo_url' },
  ];
  const updates: Record<string, string> = {};
  const uploadedPaths: string[] = [];
  for (const upload of uploads) {
    const uploadedPath = await uploadEmployeeDocumentFile(upload, setUploadState);
    if (!uploadedPath) continue;
    updates[upload.field] = uploadedPath;
    if (upload.key === 'id' && !files.iqama) {
      updates['iqama_photo_url'] = uploadedPath;
    }
    uploadedPaths.push(uploadedPath);
  }
  if (Object.keys(updates).length > 0) {
    await employeeService.updateEmployeeDocumentPaths(empId, updates);
  }
  return uploadedPaths;
}

export async function clearRemovedDocumentsOnEdit(
  empId: string,
  removedDocs: Array<{ storagePath: string; field: string }>,
  isEdit: boolean,
): Promise<void> {
  if (removedDocs.length === 0 || !isEdit) return;
  const pathsToDelete = removedDocs.map((d) => d.storagePath);
  const fieldsToNull: Record<string, null> = {};
  removedDocs.forEach((d) => { fieldsToNull[d.field] = null; });
  await employeeService.deleteEmployeeDocuments(pathsToDelete).catch((e) => {
    logError('[AddEmployeeModal] failed to delete removed documents from storage', e, { level: 'warn' });
  });
  await employeeService.updateEmployeeDocumentPaths(empId, fieldsToNull).catch((e) => {
    logError('[AddEmployeeModal] failed to clear removed document paths', e, { level: 'warn' });
  });
}

/** @returns true if rollback failed fatally (caller should not show generic error). */
export async function rollbackNewEmployeeAfterSaveFailure(
  createdEmployeeId: string | null,
  uploadedDocumentPaths: string[],
  showToast: ReturnType<typeof useToast>['toast'],
): Promise<boolean> {
  if (!createdEmployeeId) return false;
  try {
    await employeeService.deleteEmployeeDocuments(uploadedDocumentPaths);
    await employeeService.deleteById(createdEmployeeId);
    return false;
  } catch (rollbackErr: unknown) {
    logError('[AddEmployeeModal] rollback failed after save failure', rollbackErr, {
      meta: { employeeId: createdEmployeeId },
    });
    showToast({
      title: tl('خطأ في الحفظ'),
      description: tl('فشل حفظ الموظف وتعذر التراجع التلقائي بالكامل. يرجى مراجعة الدعم الفني.'),
      variant: 'destructive',
    });
    return true;
  }
}

export function buildEmployeeDefaultValues(editEmployee?: EmployeeData | null): EmployeeFormValues {
  return {
    name: editEmployee?.name ?? '',
    name_en: editEmployee?.name_en ?? '',
    job_title: editEmployee?.job_title ?? '',
    phone: editEmployee?.phone ?? '',
    email: normalizeEmployeeEmail(editEmployee?.email ?? ''),
    national_id: editEmployee?.national_id ?? '',
    nationality: editEmployee?.nationality ?? '',
    commercial_record: editEmployee?.commercial_record ?? '',
    qiwa_contract_value: editEmployee?.qiwa_contract_value?.toString() ?? '',
    qiwa_basic_salary: editEmployee?.qiwa_basic_salary?.toString() ?? '',
    qiwa_housing_allowance: editEmployee?.qiwa_housing_allowance?.toString() ?? '',
    qiwa_transport_allowance: editEmployee?.qiwa_transport_allowance?.toString() ?? '',
    qiwa_other_cash_allowances: editEmployee?.qiwa_other_cash_allowances?.toString() ?? '',
    bank_account_number: normalizeEmployeeBankAccount(editEmployee?.bank_account_number ?? ''),
    cities: normalizeEmployeeCities(editEmployee?.cities ?? [], editEmployee?.city),
    join_date: editEmployee?.join_date ?? '',
    birth_date: editEmployee?.birth_date ?? '',
    residency_expiry: editEmployee?.residency_expiry ?? '',
    health_insurance_expiry: editEmployee?.health_insurance_expiry ?? '',
    license_expiry: editEmployee?.license_expiry ?? '',
    probation_end_date: editEmployee?.probation_end_date ?? '',
    probation_days: '',
    license_status: (['has_license', 'no_license', 'applied'].includes(editEmployee?.license_status ?? '')
      ? editEmployee?.license_status
      : 'no_license') as EmployeeFormValues['license_status'],
    sponsorship_status: (['sponsored', 'not_sponsored', 'absconded', 'terminated'].includes(editEmployee?.sponsorship_status ?? '')
      ? editEmployee?.sponsorship_status
      : 'not_sponsored') as EmployeeFormValues['sponsorship_status'],
    status: (['active', 'inactive', 'ended'].includes(editEmployee?.status ?? '')
      ? editEmployee?.status
      : 'active') as EmployeeFormValues['status'],
    preferred_language: (['ar', 'en'].includes(editEmployee?.preferred_language ?? '')
      ? editEmployee?.preferred_language
      : 'ar') as EmployeeFormValues['preferred_language'],
    telegram_chat_id: editEmployee?.telegram_chat_id ? String(editEmployee.telegram_chat_id) : '',
    telegram_username: editEmployee?.telegram_username ?? '',
  };
}

export function getFooterActionContent(step: number, saving: boolean, isEdit: boolean): React.ReactNode {
  if (saving) return tl('جاري الحفظ...');
  const isLastStep = step === STEPS.length - 1;
  if (isLastStep) {
    const submitLabel = isEdit ? tl('حفظ التعديلات') : tl('حفظ المندوب');
    return <><Check size={15} /> {submitLabel}</>;
  }
  return tl('التالي');
}
