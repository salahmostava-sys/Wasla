import { vehicleService } from '@services/vehicleService';
import { useAuthedQuery } from '@shared/hooks/useAuthedQuery';

export const vehicleAssignmentDataQueryKey = (userId: string, month?: string) => ['vehicle-assignment', userId, 'page-data', month] as const;

export const useVehicleAssignmentData = (selectedMonth?: string) => {
  return useAuthedQuery({
    buildQueryKey: (uid) => vehicleAssignmentDataQueryKey(uid, selectedMonth),
    queryFn: async () => {
      const [assignments, rentalAssignments, vehicles, employees] = await Promise.all([
        vehicleService.getAssignmentsWithRelations(selectedMonth),
        vehicleService.getRentalAssignmentsWithRelations(),
        vehicleService.getAll(),
        vehicleService.getActiveEmployees(),
      ]);

      return {
        assignments,
        rentalAssignments,
        vehicles,
        employees,
      };
    },
    staleTime: 5 * 60_000,
  });
};
