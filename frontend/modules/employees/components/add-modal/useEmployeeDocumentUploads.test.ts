import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { EmployeeData } from './addEmployee.types';
import { useEmployeeDocumentUploads } from './useEmployeeDocumentUploads';

const employee: EmployeeData = {
  id: 'employee-1',
  name: 'أحمد محمد',
  personal_photo_url: 'employee-1/personal_photo.jpg',
  status: 'active',
  salary_type: 'shift',
  base_salary: 3000,
};

describe('useEmployeeDocumentUploads', () => {
  it('tracks replacement and removal of an existing document without duplicate deletion records', () => {
    const { result } = renderHook(() => useEmployeeDocumentUploads(employee));

    expect(result.current.uploadedFilesCount).toBe(1);
    expect(result.current.uploadProgressPercentage).toBe(25);
    expect(result.current.totalUploadSlots).toBe(4);

    const replacement = new File(['photo'], 'replacement.jpg', { type: 'image/jpeg' });
    act(() => result.current.selectFile('personal', replacement));

    expect(result.current.files.personal).toBe(replacement);
    expect(result.current.uploadState.personal.status).toBe('selected');

    act(() => {
      result.current.removeFile('personal', employee.personal_photo_url, 'personal_photo_url');
      result.current.removeFile('personal', employee.personal_photo_url, 'personal_photo_url');
    });

    expect(result.current.files.personal).toBeNull();
    expect(result.current.uploadState.personal.status).toBe('idle');
    expect(result.current.removedDocuments).toEqual([
      {
        storagePath: 'employee-1/personal_photo.jpg',
        field: 'personal_photo_url',
      },
    ]);
  });

  it('keeps identity and residency document state independent', () => {
    const employeeWithIdentity: EmployeeData = {
      ...employee,
      personal_photo_url: null,
      id_photo_url: 'employee-1/id-photo.jpg',
      iqama_photo_url: null,
    };

    const { result } = renderHook(() => useEmployeeDocumentUploads(employeeWithIdentity));

    expect(result.current.uploadState.id.status).toBe('uploaded');
    expect(result.current.uploadState.iqama.status).toBe('idle');
    expect(result.current.uploadedFilesCount).toBe(1);
    expect(result.current.totalUploadSlots).toBe(4);

    act(() => {
      result.current.selectFile(
        'iqama',
        new File(['residency'], 'residency.jpg', { type: 'image/jpeg' }),
      );
    });

    expect(result.current.removedDocuments).toEqual([]);
  });

  it.each([
    ['personal', 'employee-1/personal.jpg', 'personal_photo_url'],
    ['id', 'employee-1/id.jpg', 'id_photo_url'],
    ['iqama', 'employee-1/iqama.jpg', 'iqama_photo_url'],
    ['license', 'employee-1/license.jpg', 'license_photo_url'],
  ] as const)('keeps the %s removal mapping unchanged', (key, storagePath, field) => {
    const { result } = renderHook(() => useEmployeeDocumentUploads(employee));

    act(() => result.current.removeFile(key, storagePath, field));

    expect(result.current.removedDocuments).toEqual([{ storagePath, field }]);
  });
});
