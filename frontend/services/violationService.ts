import { supabase } from '@services/supabase/client';
import { toServiceError } from '@services/serviceError';
import { sanitizeLikeQuery } from '@shared/lib/security';
import type { TablesInsert } from '@services/supabase/types';

const VIOLATION_REVIEW_TABLE = 'violation_review_queue';

export const violationService = {
  getViolationReviews: async () => {
    const { data, error } = await supabase
      .from(VIOLATION_REVIEW_TABLE)
      .select('id, violation_number, incident_date, violation_time, violation_city, amount, violation_description, violation_plate_number, violation_vehicle_brand, note, assigned_employee_id, assignment_source, status, employees:assigned_employee_id(id, name)')
      .eq('status', 'pending')
      .order('created_at', { ascending: false });
    if (error) throw toServiceError(error, 'violationService.getViolationReviews');
    return data ?? [];
  },

  bulkCreateViolationReviews: async (payloads: Record<string, unknown>[]) => {
    const { error } = await supabase
      .from(VIOLATION_REVIEW_TABLE)
      .upsert(payloads as never, { onConflict: 'violation_number', ignoreDuplicates: true });
    if (error) throw toServiceError(error, 'violationService.bulkCreateViolationReviews');
    return payloads.length;
  },

  assignViolationReview: async (reviewId: string, employeeId: string) => {
    const { error } = await supabase
      .from(VIOLATION_REVIEW_TABLE)
      .update({ assigned_employee_id: employeeId, assignment_source: 'manual' } as never)
      .eq('id', reviewId);
    if (error) throw toServiceError(error, 'violationService.assignViolationReview');
  },

  deleteViolationReviews: async (reviewIds: string[]) => {
    if (reviewIds.length === 0) return;
    const { error } = await supabase.from(VIOLATION_REVIEW_TABLE).delete().in('id', reviewIds);
    if (error) throw toServiceError(error, 'violationService.deleteViolationReviews');
  },

  transferAssignedViolationReviews: async (reviewIds: string[]) => {
    const { data, error } = await supabase.rpc('transfer_assigned_violation_reviews' as never, {
      p_review_ids: reviewIds,
    } as never);
    if (error) throw toServiceError(error, 'violationService.transferAssignedViolationReviews');
    return Number(data) || 0;
  },

  getViolations: async () => {
    const { data, error } = await supabase
      .from('external_deductions')
      // Avoid joins/columns that may differ across deployments until schema is stabilized.
      .select('id, employee_id, amount, incident_date, apply_month, approval_status, note, violation_number, violation_time, violation_city, violation_description, violation_plate_number, violation_vehicle_brand')
      .eq('type', 'fine')
      .order('created_at', { ascending: false })
      .limit(500);
    if (error) throw toServiceError(error, 'violationService.getViolations');
    return data ?? [];
  },

  findVehiclesByPlateQuery: async (q: string) => {
    const { data, error } = await supabase
      .from('vehicles')
      .select('id, plate_number, plate_number_en, brand, type')
      .or(`plate_number.ilike.%${sanitizeLikeQuery(q)}%,plate_number_en.ilike.%${sanitizeLikeQuery(q)}%`)
      .eq('status', 'active')
      .limit(8);
    if (error) throw toServiceError(error, 'violationService.findVehiclesByPlateQuery');
    return data ?? [];
  },

  findVehicleIdsByPlate: async (plate: string) => {
    const { data, error } = await supabase.from('vehicles').select('id').ilike('plate_number', `%${sanitizeLikeQuery(plate)}%`).limit(5);
    if (error) throw toServiceError(error, 'violationService.findVehicleIdsByPlate');
    return data ?? [];
  },

  getAssignmentsByVehicleIds: async (vehicleIds: string[]) => {
    const { data, error } = await supabase
      .from('vehicle_assignments')
      .select('id, vehicle_id, employee_id, start_date, start_at, returned_at, end_date, employees(id, name, national_id), vehicles(plate_number, brand, type)')
      .in('vehicle_id', vehicleIds)
      .order('start_at', { ascending: false });
    if (error) throw toServiceError(error, 'violationService.getAssignmentsByVehicleIds');
    return data ?? [];
  },

  getExistingFineDeductions: async (employeeIds: string[], incidentDate: string, applyMonth: string) => {
    const { data, error } = await supabase
      .from('external_deductions')
      .select('id, employee_id, amount')
      .eq('type', 'fine')
      .in('employee_id', employeeIds)
      .eq('incident_date', incidentDate)
      .eq('apply_month', applyMonth);
    if (error) throw toServiceError(error, 'violationService.getExistingFineDeductions');
    return data ?? [];
  },

  createFineDeduction: async (payload: Record<string, unknown>) => {
    const { data, error } = await supabase.from('external_deductions').insert(payload as unknown as TablesInsert<'external_deductions'>).select('id').single();
    if (error) throw toServiceError(error, 'violationService.createFineDeduction');
    return data;
  },

  /** Ticket numbers already stored, so importing the same report twice is a no-op. */
  getExistingViolationNumbers: async (): Promise<Set<string>> => {
    const { data, error } = await supabase
      .from('external_deductions')
      .select('violation_number')
      .eq('type', 'fine')
      .not('violation_number', 'is', null);
    if (error) throw toServiceError(error, 'violationService.getExistingViolationNumbers');
    return new Set((data ?? []).map((r) => r.violation_number).filter((n): n is string => Boolean(n)));
  },

  /**
   * Inserts imported violations in chunks so one oversized request can't fail the whole
   * import, and reports per-chunk failures instead of throwing the successes away.
   */
  bulkCreateFineDeductions: async (
    payloads: Record<string, unknown>[],
    chunkSize = 200,
  ): Promise<{ saved: number; failed: number }> => {
    let saved = 0;
    let failed = 0;
    for (let start = 0; start < payloads.length; start += chunkSize) {
      const chunk = payloads.slice(start, start + chunkSize);
      const { error } = await supabase
        .from('external_deductions')
        .insert(chunk as unknown as TablesInsert<'external_deductions'>[]);
      if (error) failed += chunk.length;
      else saved += chunk.length;
    }
    return { saved, failed };
  },

  updateViolation: async (id: string, payload: Record<string, unknown>) => {
    const { error } = await supabase.from('external_deductions').update(payload as never).eq('id', id);
    if (error) throw toServiceError(error, 'violationService.updateViolation');
  },

  deleteViolation: async (id: string) => {
    const { error } = await supabase.from('external_deductions').delete().eq('id', id);
    if (error) throw toServiceError(error, 'violationService.deleteViolation');
  },

  deleteViolations: async (ids: string[]) => {
    if (ids.length === 0) return;
    const { error } = await supabase.from('external_deductions').delete().in('id', ids).eq('type', 'fine');
    if (error) throw toServiceError(error, 'violationService.deleteViolations');
  },

  findMatchingAdvanceForFine: async (employeeId: string, applyMonth: string, amountMin: number, amountMax: number) => {
    const { data, error } = await supabase
      .from('advances')
      .select('id')
      .eq('employee_id', employeeId)
      .eq('status', 'active')
      .eq('first_deduction_month', applyMonth)
      .gte('monthly_amount', amountMin)
      .lte('monthly_amount', amountMax)
      .limit(1);
    if (error) throw toServiceError(error, 'violationService.findMatchingAdvanceForFine');
    return data ?? [];
  },

  createAdvanceFromFine: async (payload: Record<string, unknown>) => {
    const { data, error } = await supabase.from('advances').insert(payload as unknown as TablesInsert<'advances'>).select('id').single();
    if (error) throw toServiceError(error, 'violationService.createAdvanceFromFine');
    return data;
  },

  createSingleInstallment: async (payload: Record<string, unknown>) => {
    const { error } = await supabase.from('advance_installments').insert(payload as unknown as TablesInsert<'advance_installments'>);
    if (error) throw toServiceError(error, 'violationService.createSingleInstallment');
  },
};
