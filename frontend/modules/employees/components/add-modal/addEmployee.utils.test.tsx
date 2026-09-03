import type { Dispatch, SetStateAction } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { EmployeeDocUploadState, EmployeeDocumentFiles } from './addEmployee.types';
import type { EmployeeFormValues } from './addEmployee.schema';
import { buildEmployeePayload, uploadNewEmployeeDocuments } from './addEmployee.utils';

const employeeServiceMocks = vi.hoisted(() => ({
  uploadEmployeeDocument: vi.fn(),
  updateEmployeeDocumentPaths: vi.fn(),
}));

vi.mock('@services/employeeService', () => ({
  employeeService: employeeServiceMocks,
}));

describe('uploadNewEmployeeDocuments', () => {
  it('preserves zero as a valid Qiwa contract value', () => {
    const payload = buildEmployeePayload({
      name: 'Zero Qiwa',
      name_en: '',
      job_title: '',
      phone: '0500000000',
      email: '',
      national_id: '1012345678',
      nationality: '',
      commercial_record: '',
      cities: [],
      qiwa_contract_value: '0',
      bank_account_number: '',
      join_date: '',
      birth_date: '',
      residency_expiry: '2027-01-01',
      health_insurance_expiry: '',
      license_expiry: '',
      probation_end_date: '',
      probation_days: '',
      license_status: 'no_license',
      sponsorship_status: 'not_sponsored',
      status: 'active',
      preferred_language: 'ar',
      telegram_chat_id: '',
      telegram_username: '',
    } satisfies EmployeeFormValues);

    expect(payload.qiwa_contract_value).toBe(0);
  });

  it('preserves the four document storage and database field mappings', async () => {
    employeeServiceMocks.uploadEmployeeDocument.mockImplementation(async (path: string) => ({ path }));
    employeeServiceMocks.updateEmployeeDocumentPaths.mockResolvedValue(undefined);
    const files: EmployeeDocumentFiles = {
      personal: new File(['personal'], 'personal.jpg', { type: 'image/jpeg' }),
      id: new File(['identity'], 'identity.pdf', { type: 'application/pdf' }),
      iqama: new File(['residency'], 'residency.png', { type: 'image/png' }),
      license: new File(['license'], 'license.webp', { type: 'image/webp' }),
    };
    const setUploadState = vi.fn() as Dispatch<SetStateAction<EmployeeDocUploadState>>;

    await uploadNewEmployeeDocuments('employee-1', files, setUploadState);

    expect(employeeServiceMocks.uploadEmployeeDocument.mock.calls.map(([path]) => path)).toEqual([
      'employee-1/personal_photo.jpg',
      'employee-1/id_photo.pdf',
      'employee-1/iqama_photo.png',
      'employee-1/license_photo.webp',
    ]);
    expect(employeeServiceMocks.updateEmployeeDocumentPaths).toHaveBeenCalledWith('employee-1', {
      personal_photo_url: 'employee-1/personal_photo.jpg',
      id_photo_url: 'employee-1/id_photo.pdf',
      iqama_photo_url: 'employee-1/iqama_photo.png',
      license_photo_url: 'employee-1/license_photo.webp',
    });
  });

});
