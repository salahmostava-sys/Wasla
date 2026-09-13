import { employeeService } from '@services/employeeService';
import { useAuthedQuery } from '@shared/hooks/useAuthedQuery';
import { employeeQueryKeys } from '@shared/lib/queryKeys/employees';

const EMPLOYEES_FETCH_TIMEOUT_MS = 12_000;

/**
 * Fetches all employees with their platform app assignments.
 * Data is cached for 60 seconds. In-flight requests are cancelled when the
 * query becomes stale or unmounts, and are aborted after 12 seconds.
 */
export const useEmployees = () => {
  return useAuthedQuery({
    buildQueryKey: employeeQueryKeys.list,
    queryFn: async ({ signal }) => {
      const requestController = new AbortController();
      const cancelRequest = () => requestController.abort();
      if (signal.aborted) cancelRequest();
      else signal.addEventListener('abort', cancelRequest, { once: true });

      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error('انتهت مهلة تحميل البيانات. حاول مرة أخرى.'));
          requestController.abort();
        }, EMPLOYEES_FETCH_TIMEOUT_MS);
      });

      try {
        const rows = await Promise.race([
          employeeService.getAll(requestController.signal),
          timeoutPromise,
        ]);
        return rows || [];
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
        signal.removeEventListener('abort', cancelRequest);
      }
    },
    staleTime: 5 * 60_000,
  });
};
