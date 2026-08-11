import { supabase } from '@services/supabase/client';
import { throwIfError } from '@services/serviceError';
import { sanitizeLikeQuery } from '@shared/lib/security';
import { filterOperationallyVisibleEmployees } from '@shared/lib/employeeVisibility';

type EmployeeSearchRow = {
  id: string;
  name: string;
  name_en: string | null;
  phone: string | null;
  national_id: string | null;
  status: string;
  sponsorship_status: string | null;
  probation_end_date: string | null;
  job_title: string | null;
};

type VehicleSearchRow = {
  id: string;
  plate_number: string;
  brand: string | null;
  model: string | null;
  status: string;
};

export const searchService = {
  searchEmployeesAndVehicles: async (query: string) => {
    const sq = sanitizeLikeQuery(query);
    if (!sq) {
      return { employees: [], vehicles: [], employeeError: null, vehicleError: null };
    }
    const safeTerm = `%${sq}%`;
    const [employeesRes, vehiclesRes] = await Promise.all([
      supabase
        .from('employees')
        .select('id, name, name_en, phone, national_id, status, sponsorship_status, probation_end_date, job_title')
        .or(`name.ilike.${safeTerm},name_en.ilike.${safeTerm},phone.ilike.${safeTerm},national_id.ilike.${safeTerm}`)
        .eq('status', 'active')
        // Fetch extra matches before applying the shared sponsorship filter so
        // excluded employees cannot consume all five visible result slots.
        .limit(20),
      supabase
        .from('vehicles')
        .select('id, plate_number, brand, model, status')
        .ilike('plate_number', safeTerm)
        .limit(3),
    ]);
    throwIfError(employeesRes.error, 'searchService.searchEmployeesAndVehicles.employees');
    throwIfError(vehiclesRes.error, 'searchService.searchEmployeesAndVehicles.vehicles');
    return {
      employees: filterOperationallyVisibleEmployees(
        (employeesRes.data || []) as EmployeeSearchRow[],
      ).slice(0, 5),
      vehicles: (vehiclesRes.data || []) as VehicleSearchRow[],
      employeeError: null,
      vehicleError: null,
    };
  },
};
