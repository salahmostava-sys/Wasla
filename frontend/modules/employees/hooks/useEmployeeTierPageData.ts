import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { employeeTierService } from '@services/employeeTierService';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { useQueryErrorToast } from '@shared/hooks/useQueryErrorToast';
import { defaultQueryRetry } from '@shared/lib/query';
import { buildTierPageData } from '@modules/employees/lib/tierPageModel';
import type { TierRow } from '@modules/employees/types/tier.types';
import { useTranslation } from 'react-i18next';

export const employeeTierQueryKeys = {
  all: ['employee-tiers'] as const,
  pageData: (userId: string) => [...employeeTierQueryKeys.all, userId, 'page-data'] as const,
};

export function useEmployeeTierPageData() {
  const { t } = useTranslation();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const [tiers, setTiers] = useState<TierRow[]>([]);
  const query = useQuery({
    queryKey: employeeTierQueryKeys.pageData(uid),
    enabled,
    queryFn: async () => {
      const [tierRows, employeeRows, appRows] = await Promise.all([
        employeeTierService.getTiers(),
        employeeTierService.getEmployees(),
        employeeTierService.getActiveApps(),
      ]);
      return buildTierPageData(
        (tierRows ?? []) as TierRow[],
        employeeRows ?? [],
        appRows ?? [],
      );
    },
    retry: defaultQueryRetry,
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (query.data) setTiers(query.data.tiers);
  }, [query.data]);

  useQueryErrorToast(query.isError, query.error, t('communicationsLoadError'), query.refetch);

  return {
    tiers,
    employees: query.data?.employees ?? [],
    monitoredEmployees: query.data?.monitoredEmployees ?? [],
    apps: query.data?.apps ?? [],
    loading: query.isLoading,
    refetch: query.refetch,
  };
}
