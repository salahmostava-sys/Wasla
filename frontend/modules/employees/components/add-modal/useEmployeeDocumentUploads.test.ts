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
});
