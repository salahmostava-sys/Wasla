import type { Dispatch, SetStateAction } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { EmployeeDocUploadState, EmployeeDocumentFiles } from './addEmployee.types';
import { uploadNewEmployeeDocuments } from './addEmployee.utils';

const employeeServiceMocks = vi.hoisted(() => ({
  uploadEmployeeDocument: vi.fn(),
  updateEmployeeDocumentPaths: vi.fn(),
}));

vi.mock('@services/employeeService', () => ({
  employeeService: employeeServiceMocks,
}));

describe('uploadNewEmployeeDocuments', () => {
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
