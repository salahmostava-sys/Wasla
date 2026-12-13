import { supabase } from '@services/supabase/client';
import { throwIfError } from '@services/serviceError';
import { fetchAllPages } from '@shared/lib/supabaseUtils';
import type { TablesInsert } from '@services/supabase/types';

const TIER_CHUNK_SIZE = 200;

export const employeeTierService = {
  getTiers: async () => {
    try {
      return await fetchAllPages(async (offset, limit) => await supabase
        .from('employee_tiers')
        .select('*')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(offset, offset + limit - 1));
    } catch (error) {
      throwIfError(error, 'employeeTierService.getTiers');
      return [];
    }
  },
  getEmployees: async () => {
    try {
      return await fetchAllPages(async (offset, limit) => await supabase
        .from('employees')
        .select('id, name, sponsorship_status, status')
        .order('name')
        .order('id')
        .range(offset, offset + limit - 1));
    } catch (error) {
      throwIfError(error, 'employeeTierService.getEmployees');
      return [];
    }
  },
  getActiveApps: async () => {
    const { data, error } = await supabase.from('apps').select('id, name, brand_color, text_color').eq('is_active', true).order('name');
    throwIfError(error, 'employeeTierService.getActiveApps');
    return data ?? [];
  },
  updateTier: async (id: string, payload: Record<string, unknown>) => {
    const { data, error } = await supabase.from('employee_tiers').update(payload as never).eq('id', id);
    throwIfError(error, 'employeeTierService.updateTier');
    return data ?? [];
  },
  updateTiers: async (ids: string[], payload: Record<string, unknown>) => {
    if (!ids.length) return;
    for (let i = 0; i < ids.length; i += TIER_CHUNK_SIZE) {
      const chunk = ids.slice(i, i + TIER_CHUNK_SIZE);
      const { error } = await supabase.from('employee_tiers').update(payload as never).in('id', chunk);
      throwIfError(error, 'employeeTierService.updateTiers');
    }
  },
  createTier: async (payload: Record<string, unknown>) => {
    const { data, error } = await supabase.from('employee_tiers').insert(payload as unknown as TablesInsert<'employee_tiers'>);
    throwIfError(error, 'employeeTierService.createTier');
    return data ?? [];
  },
  deleteTier: async (id: string) => {
    const { error } = await supabase.from('employee_tiers').delete().eq('id', id);
    throwIfError(error, 'employeeTierService.deleteTier');
  },
  deleteTiers: async (ids: string[]) => {
    if (!ids.length) return;
    const { error } = await supabase.from('employee_tiers').delete().in('id', ids);
    throwIfError(error, 'employeeTierService.deleteTiers');
  },
  getActiveAssignmentWithVehicleByEmployee: async (employeeId: string) => {
    const { data, error } = await supabase
      .from('vehicle_assignments')
      .select('vehicle_id, vehicles(plate_number)')
      .eq('employee_id', employeeId)
      .is('end_date', null)
      .limit(1);
    throwIfError(error, 'employeeTierService.getActiveAssignmentWithVehicleByEmployee');
    return data ?? [];
  },
  getActiveAssignmentsWithVehicleByEmployees: async (employeeIds: string[]) => {
    if (!employeeIds.length) return [];
    const results: Array<{ employee_id: string; vehicle_id: string; vehicles: { plate_number: string | null } | null }> = [];
    for (let i = 0; i < employeeIds.length; i += TIER_CHUNK_SIZE) {
      const chunk = employeeIds.slice(i, i + TIER_CHUNK_SIZE);
      const { data, error } = await supabase
        .from('vehicle_assignments')
        .select('employee_id, vehicle_id, vehicles(plate_number)')
        .in('employee_id', chunk)
        .is('end_date', null)
        .is('returned_at', null);
      throwIfError(error, 'employeeTierService.getActiveAssignmentsWithVehicleByEmployees');
      if (data) results.push(...(data as unknown as typeof results));
    }
    return results;
  },
};
