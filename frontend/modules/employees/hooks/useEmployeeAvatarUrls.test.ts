import { describe, expect, it } from 'vitest';
import { employeeAvatarPaths } from './useEmployeeAvatarUrls';

describe('employee avatar query keys', () => {
  const employees = ['B/2.jpg', 'a/1.jpg', 'a/1.jpg', '../invalid', 'b/2.jpg']
    .map(url => ({ personal_photo_url: url }));

  it('deduplicates valid paths without changing their case or depending on row order', () => {
    const paths = employeeAvatarPaths(employees, true);
    expect(paths).toEqual(employeeAvatarPaths([...employees].reverse(), true));
    expect(new Set(paths)).toEqual(new Set(['B/2.jpg', 'a/1.jpg', 'b/2.jpg']));
  });

  it('requests no signatures when names are hidden', () => {
    expect(employeeAvatarPaths(employees, false)).toEqual([]);
  });
});
