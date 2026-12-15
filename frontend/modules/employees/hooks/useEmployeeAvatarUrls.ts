import { useQuery } from '@tanstack/react-query';
import { storageService } from '@services/storageService';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { extractStoragePath } from '@shared/hooks/useSignedUrl';
import { sanitizeStoragePath } from '@shared/lib/storagePath';
import type { Employee } from '../types/employee.types';

export function employeeAvatarPath(value: string | null | undefined) {
  const path = extractStoragePath(value);
  return path ? sanitizeStoragePath(path) : null;
}

export function employeeAvatarPaths(employees: readonly Pick<Employee, 'personal_photo_url'>[], showNames: boolean) {
  if (!showNames) return [];
  const paths = employees.map(employee => employeeAvatarPath(employee.personal_photo_url))
    .filter((path): path is string => path !== null);
  return [...new Set(paths)].sort((a, b) => a.localeCompare(b, 'en'));
}

export function useEmployeeAvatarUrls(employees: readonly Employee[], showNames: boolean) {
  const { enabled, userId } = useAuthQueryGate();
  const paths = employeeAvatarPaths(employees, showNames);

  const query = useQuery({
    queryKey: ['employee-avatar-urls', authQueryUserId(userId), paths],
    enabled: enabled && paths.length > 0,
    queryFn: () => storageService.createSignedUrls('employee-documents', paths, 600),
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
    retry: false,
  });
  return enabled ? query.data : undefined;
}
