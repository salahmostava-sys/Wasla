import { supabase } from '@services/supabase/client';
import { handleSupabaseError } from '@services/serviceError';
import { filterOperationallyVisibleEmployees } from '@shared/lib/employeeVisibility';
import { monthBounds } from '@shared/lib/businessMonth';
import { fetchAllPages } from '@shared/lib/supabaseUtils';
import type { TablesInsert } from '@services/supabase/types';

/** أقصى عدد صفوف يُجلب لقوائم المركبات وسجلات التوزيع (يتوافق مع حد PostgREST الافتراضي). */
export const VEHICLES_QUERY_MAX_ROWS = 1000;

export interface VehiclePayload {
  plate_number: string;
  plate_number_en?: string | null;
  type?: 'motorcycle' | 'car';
  brand?: string | null;
  model?: string | null;
  year?: number | null;
  status?: 'active' | 'inactive' | 'ended' | 'breakdown' | 'maintenance' | 'rental';
  has_fuel_chip?: boolean | null;
  insurance_expiry?: string | null;
  registration_expiry?: string | null;
  authorization_expiry?: string | null;
  chassis_number?: string | null;
  serial_number?: string | null;
  assigned_employee_id?: string | null;
  notes?: string | null;
  rental_start_date?: string | null;
  rental_monthly_amount?: number | null;
  rental_lessor_name?: string | null;
}

export type VehicleDocumentType = 'license' | 'insurance' | 'registration' | 'authorization' | 'other';

export interface VehicleDocument {
  id: string;
  vehicle_id: string;
  doc_type: VehicleDocumentType;
  title: string | null;
  file_path: string;
  file_name: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
}

export interface VehicleDocumentPayload {
  vehicle_id: string;
  doc_type: VehicleDocumentType;
  title?: string | null;
  file_path: string;
  file_name: string;
  notes?: string | null;
}

export interface VehicleAssignmentPayload {
  vehicle_id: string;
  employee_id: string;
  start_date: string;
  start_at?: string | null;
  returned_at?: string | null;
  end_date?: string | null;
  reason?: string | null;
  notes?: string | null;
}

export interface VehicleRentalAssignmentPayload {
  vehicle_id: string;
  lessor_name: string;
  start_date: string;
  end_date?: string | null;
  notes?: string | null;
}

export const vehicleService = {
  getAll: async () => {
    try {
      return await fetchAllPages(async (offset, limit) => await supabase
        .from('vehicles')
        .select('*')
        .order('plate_number')
        .order('id')
        .range(offset, offset + limit - 1), { pageSize: VEHICLES_QUERY_MAX_ROWS });
    } catch (error) {
      return handleSupabaseError(error, 'vehicleService.getAll');
    }
  },

  getAllWithCurrentRider: async () => {
    const [vehicles, assignments] = await Promise.all([
      fetchAllPages(async (offset, limit) => await supabase
        .from('vehicles')
        .select('*')
        .order('plate_number')
        .order('id')
        .range(offset, offset + limit - 1), { pageSize: VEHICLES_QUERY_MAX_ROWS })
        .catch((error: unknown) => handleSupabaseError(error, 'vehicleService.getAllWithCurrentRider.vehicles')),
      fetchAllPages<{ vehicle_id?: string; employees?: { name?: string } | null }>(async (offset, limit) => await supabase
        .from('vehicle_assignments')
        .select('vehicle_id, employees(name)')
        .is('end_date', null)
        .is('returned_at', null)
        .order('id')
        .range(offset, offset + limit - 1), { pageSize: VEHICLES_QUERY_MAX_ROWS })
        .catch((error: unknown) => handleSupabaseError(error, 'vehicleService.getAllWithCurrentRider.assignments')),
    ]);

    const assignMap: Record<string, string> = {};
    assignments.forEach((a) => {
      if (a.vehicle_id && a.employees?.name) assignMap[a.vehicle_id] = a.employees.name;
    });

    return vehicles.map((v: { id: string }) => ({
      ...v,
      current_rider: assignMap[v.id] ?? null,
    }));
  },

  getById: async (id: string) => {
    const { data, error } = await supabase
      .from('vehicles')
      .select('*')
      .eq('id', id)
      .single();
    if (error) handleSupabaseError(error, 'vehicleService.getById');
    return data;
  },

  create: async (payload: VehiclePayload) => {
    const { assigned_employee_id: _, ...dbPayload } = payload;
    const { data, error } = await supabase
      .from('vehicles')
      .insert(dbPayload as unknown as TablesInsert<'vehicles'>)
      .select()
      .single();
    if (error) handleSupabaseError(error, 'vehicleService.create');
    return data;
  },

  update: async (id: string, payload: Partial<VehiclePayload>) => {
    const { assigned_employee_id: _, ...dbPayload } = payload;
    const { data, error } = await supabase
      .from('vehicles')
      .update(dbPayload as unknown as TablesInsert<'vehicles'>)
      .eq('id', id)
      .select()
      .single();
    if (error) handleSupabaseError(error, 'vehicleService.update');
    return data;
  },

  upsert: async (payload: Partial<VehiclePayload> & { plate_number: string }) => {
    const { assigned_employee_id: _, ...dbPayload } = payload;
    const { data, error } = await supabase
      .from('vehicles')
      .upsert(dbPayload as unknown as TablesInsert<'vehicles'>, { onConflict: 'plate_number' })
      .select()
      .single();
    if (error) handleSupabaseError(error, 'vehicleService.upsert');
    return data;
  },

  delete: async (id: string) => {
    const { error } = await supabase.from('vehicles').delete().eq('id', id);
    if (error) handleSupabaseError(error, 'vehicleService.delete');
  },

  getActiveCount: async () => {
    const { count, error } = await supabase
      .from('vehicles')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'active');
    if (error) handleSupabaseError(error, 'vehicleService.getActiveCount');
    return count ?? 0;
  },

  getAssignments: async () => {
    try {
      return await fetchAllPages(async (offset, limit) => await supabase
        .from('vehicle_assignments')
        .select('*, vehicles(plate_number, brand), employees(name)')
        .order('start_date', { ascending: false })
        .order('id', { ascending: false })
        .range(offset, offset + limit - 1), { pageSize: VEHICLES_QUERY_MAX_ROWS });
    } catch (error) {
      return handleSupabaseError(error, 'vehicleService.getAssignments');
    }
  },

  /**
   * Assignments newest-first. Without an explicit `limit` every matching row is
   * returned (paged past PostgREST's 1000-row cap) — a flat newest-1000 cut
   * silently dropped still-active assignments that were created long ago.
   */
  getAssignmentsWithRelations: async (month?: string, limit?: number) => {
    const buildQuery = () => {
      let query = supabase
        .from('vehicle_assignments')
        .select('*, vehicles(plate_number, type), employees(name)')
        .order('created_at', { ascending: false })
        // created_at can tie; `id` keeps offset paging deterministic.
        .order('id', { ascending: false });

      if (month) {
        const { from: startOfMonth, to: endOfMonth } = monthBounds(month);

        query = query
          .lte('start_date', endOfMonth)
          .or(`end_date.is.null,end_date.gte.${startOfMonth}`);
      }
      return query;
    };

    if (limit !== undefined) {
      const { data, error } = await buildQuery().limit(limit);
      if (error) handleSupabaseError(error, 'vehicleService.getAssignmentsWithRelations');
      return data ?? [];
    }

    try {
      return await fetchAllPages(async (offset, pageSize) => await buildQuery()
        .range(offset, offset + pageSize - 1), { pageSize: VEHICLES_QUERY_MAX_ROWS });
    } catch (error) {
      handleSupabaseError(error, 'vehicleService.getAssignmentsWithRelations');
    }
  },

  getRentalAssignmentsWithRelations: async () => {
    try {
      return await fetchAllPages(async (offset, limit) => await supabase
        .from('vehicle_rental_assignments')
        .select('id, vehicle_id, lessor_name, start_date, end_date, notes, vehicles(plate_number, type)')
        .order('start_date', { ascending: false })
        .order('id', { ascending: false })
        .range(offset, offset + limit - 1), { pageSize: VEHICLES_QUERY_MAX_ROWS });
    } catch (error) {
      handleSupabaseError(error, 'vehicleService.getRentalAssignmentsWithRelations');
    }
  },

  createRentalAssignment: async (payload: VehicleRentalAssignmentPayload) => {
    const { data, error } = await supabase
      .from('vehicle_rental_assignments')
      .insert(payload)
      .select()
      .single();
    if (error) handleSupabaseError(error, 'vehicleService.createRentalAssignment');
    return data;
  },

  closeRentalAssignment: async (id: string, returnedAt: string) => {
    const { error } = await supabase
      .from('vehicle_rental_assignments')
      .update({ returned_at: returnedAt, end_date: returnedAt.slice(0, 10) })
      .eq('id', id);
    if (error) handleSupabaseError(error, 'vehicleService.closeRentalAssignment');
  },

  getActiveAssignments: async () => {
    try {
      return await fetchAllPages(async (offset, limit) => await supabase
        .from('vehicle_assignments')
        .select('vehicle_id')
        .is('end_date', null)
        .is('returned_at', null)
        .order('id')
        .range(offset, offset + limit - 1), { pageSize: VEHICLES_QUERY_MAX_ROWS });
    } catch (error) {
      return handleSupabaseError(error, 'vehicleService.getActiveAssignments');
    }
  },

  getActiveEmployees: async () => {
    try {
      const data = await fetchAllPages<{
        id: string;
        name: string;
        sponsorship_status: string | null;
        probation_end_date: string | null;
      }>(async (offset, limit) => await supabase
        .from('employees')
        .select('id, name, sponsorship_status, probation_end_date')
        .eq('status', 'active')
        .order('name')
        .order('id')
        .range(offset, offset + limit - 1), { pageSize: VEHICLES_QUERY_MAX_ROWS });
      return filterOperationallyVisibleEmployees(data);
    } catch (error) {
      return handleSupabaseError(error, 'vehicleService.getActiveEmployees');
    }
  },

  createAssignment: async (payload: VehicleAssignmentPayload) => {
    const { data, error } = await supabase
      .from('vehicle_assignments')
      .insert(payload)
      .select()
      .single();
    if (error) handleSupabaseError(error, 'vehicleService.createAssignment');
    return data;
  },

  updateAssignment: async (id: string, payload: Partial<VehicleAssignmentPayload>) => {
    const { data, error } = await supabase
      .from('vehicle_assignments')
      .update(payload)
      .eq('id', id)
      .select()
      .single();
    if (error) handleSupabaseError(error, 'vehicleService.updateAssignment');
    return data;
  },

  deleteAssignment: async (id: string) => {
    const { error } = await supabase.from('vehicle_assignments').delete().eq('id', id);
    if (error) handleSupabaseError(error, 'vehicleService.deleteAssignment');
  },

  closeActiveAssignment: async (vehicleId: string, endDate: string) => {
    const { error } = await supabase
      .from('vehicle_assignments')
      .update({ end_date: endDate })
      .eq('vehicle_id', vehicleId)
      .is('end_date', null);
    if (error) handleSupabaseError(error, 'vehicleService.closeActiveAssignment');
  },

  getForSelect: async () => {
    try {
      return await fetchAllPages(async (offset, limit) => await supabase
        .from('vehicles')
        .select('id, plate_number, brand')
        .order('plate_number')
        .order('id')
        .range(offset, offset + limit - 1), { pageSize: VEHICLES_QUERY_MAX_ROWS });
    } catch (error) {
      return handleSupabaseError(error, 'vehicleService.getForSelect');
    }
  },

  getDocuments: async (vehicleId: string): Promise<VehicleDocument[]> => {
    const { data, error } = await supabase
      .from('vehicle_documents')
      .select('*')
      .eq('vehicle_id', vehicleId)
      .order('created_at', { ascending: false });
    if (error) handleSupabaseError(error, 'vehicleService.getDocuments');
    return (data ?? []) as VehicleDocument[];
  },

  addDocument: async (payload: VehicleDocumentPayload): Promise<VehicleDocument> => {
    const { data, error } = await supabase
      .from('vehicle_documents')
      .insert(payload as unknown as TablesInsert<'vehicle_documents'>)
      .select()
      .single();
    if (error) handleSupabaseError(error, 'vehicleService.addDocument');
    return data as VehicleDocument;
  },

  deleteDocument: async (id: string) => {
    const { error } = await supabase.from('vehicle_documents').delete().eq('id', id);
    if (error) handleSupabaseError(error, 'vehicleService.deleteDocument');
  },
};
