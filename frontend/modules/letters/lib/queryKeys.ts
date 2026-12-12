import type { LetterListFilters } from '@services/letterService';

export const lettersQueryKeys = {
  all: (uid: string) => ['letters', uid] as const,
  list: (uid: string, filters: LetterListFilters) => ['letters', uid, 'list', filters] as const,
  stats: (uid: string, monthStart: string) => ['letters', uid, 'stats', monthStart] as const,
  detail: (uid: string, id: string) => ['letters', uid, 'detail', id] as const,
  employees: (uid: string) => ['letters', uid, 'employees'] as const,
  approvers: (uid: string) => ['letters', uid, 'approvers'] as const,
};
