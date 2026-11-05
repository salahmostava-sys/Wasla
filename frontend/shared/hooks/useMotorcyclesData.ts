import { getVehicleInventory } from '@services/vehicleReportService';
import { useAuthedQuery } from '@shared/hooks/useAuthedQuery';

export const motorcyclesDataQueryKey = (userId: string) => ['motorcycles', userId, 'list'] as const;

export const useMotorcyclesData = () => {
  return useAuthedQuery({
    buildQueryKey: motorcyclesDataQueryKey,
    queryFn: () => getVehicleInventory(),
    staleTime: 5 * 60_000,
  });
};
