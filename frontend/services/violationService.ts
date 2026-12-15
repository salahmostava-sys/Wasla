import { supabase } from '@services/supabase/client';
import { toServiceError } from '@services/serviceError';
import { sanitizeLikeQuery, sanitizePostgrestOrValue } from '@shared/lib/security';
import { fetchAllPages } from '@shared/lib/supabaseUtils';
import type { TablesInsert } from '@services/supabase/types';

const VIOLATION_REVIEW_TABLE = 'violation_review_queue';
const RENTAL_CHARGE_TABLE = 'rental_violation_charges';

/**
 * What an import actually did, as opposed to what it was asked to do.
 *
 * `attempted` and `inserted` differ whenever the queue already holds a ticket —
 * an active pending review, or a transferred one whose deduction is still live.
 * Both are legitimate outcomes, and both must be visible: reporting `attempted`
 * as the success count told the user their re-import had landed when the database
 * had skipped every row.
 */
export interface ViolationImportResult {
  attempted: number;
  inserted: number;
  skipped: number;
  /** Ticket numbers the database declined, for the user-facing summary. */
  skippedNumbers: string[];
}

export const violationService = {
  getViolationReviews: async () => {
    const { data, error } = await supabase
      .from(VIOLATION_REVIEW_TABLE)
      .select('id, violation_number, incident_date, violation_time, violation_city, amount, violation_description, violation_plate_number, violation_vehicle_brand, note, assigned_employee_id, assignment_source, charged_lessor_name, status, employees:assigned_employee_id(id, name)')
      .eq('status', 'pending')
      .order('created_at', { ascending: false });
    if (error) throw toServiceError(error, 'violationService.getViolationReviews');
    return data ?? [];
  },

  /**
   * Re-importing a report must never reopen a violation that is already charged.
   *
   * An earlier attempt forced `status: 'pending'` on conflict so that re-imports
   * would "refresh" the queue. That silently resurrected transferred rows while
   * leaving transferred_deduction_id / transferred_rental_charge_id pointing at
   * the live deduction or rental charge — a row simultaneously claiming to be
   * awaiting review and to have already been charged, which double-charges the
   * moment someone transfers it again.
   *
   * Insert-only is the correct semantics, and it is sufficient because the state
   * space is fully covered by what is already in the table:
   *
   *   pending row exists          -> conflict, skipped: still a duplicate
   *   transferred, parent live    -> conflict, skipped: must not be reopened
   *   transferred, parent deleted -> no row to conflict with. The FK added in
   *                                  20260816190000 cascades the review away with
   *                                  its parent, so re-import inserts cleanly
   *   no row                      -> inserted
   *
   * The "stale orphaned transferred review" case therefore cannot arise anymore;
   * it existed only because the link had no foreign key behind it.
   */
  bulkCreateViolationReviews: async (
    payloads: TablesInsert<'violation_review_queue'>[],
  ): Promise<ViolationImportResult> => {
    // `.select()` makes the upsert RETURN the rows it actually wrote. With
    // ignoreDuplicates the conflicting rows are skipped by the database and are
    // simply absent from that result, so counting it is the only honest measure
    // of what was imported — payloads.length counts what was ATTEMPTED, which
    // reported a full success even when every single row was a duplicate.
    const { data, error } = await supabase
      .from(VIOLATION_REVIEW_TABLE)
      .upsert(payloads, { onConflict: 'violation_number', ignoreDuplicates: true })
      .select('violation_number');
    if (error) throw toServiceError(error, 'violationService.bulkCreateViolationReviews');

    const insertedNumbers = new Set(
      (data ?? [])
        .map((row) => row.violation_number)
        .filter((number): number is string => Boolean(number)),
    );
    const skipped = payloads
      .map((payload) => payload.violation_number)
      .filter((number): number is string => Boolean(number))
      .filter((number) => !insertedNumbers.has(number));

    return {
      attempted: payloads.length,
      inserted: data?.length ?? 0,
      skipped: skipped.length,
      skippedNumbers: skipped,
    };
  },

  assignViolationReview: async (reviewId: string, employeeId: string) => {
    const { error } = await supabase
      .from(VIOLATION_REVIEW_TABLE)
      // Clearing the lessor is what keeps the one-charged-party rule satisfiable:
      // picking a rider after routing to the lessor is a correction, not a second charge.
      .update({ assigned_employee_id: employeeId, assignment_source: 'manual', charged_lessor_name: null })
      .eq('id', reviewId);
    if (error) throw toServiceError(error, 'violationService.assignViolationReview');
  },

  /** Routes a queued review to the vehicle's lessor instead of a rider. */
  chargeViolationReviewToLessor: async (reviewId: string, lessorName: string) => {
    const { error } = await supabase
      .from(VIOLATION_REVIEW_TABLE)
      .update({ charged_lessor_name: lessorName, assigned_employee_id: null, assignment_source: 'manual' })
      .eq('id', reviewId);
    if (error) throw toServiceError(error, 'violationService.chargeViolationReviewToLessor');
  },

  getRentalViolationCharges: async () => {
    // PostgREST caps a single response at 1000 rows, so a bare `.limit(1000)`
    // silently dropped every charge past the first page.
    try {
      return await fetchAllPages(async (offset, limit) => await supabase
        .from(RENTAL_CHARGE_TABLE)
        .select('id, violation_number, incident_date, violation_time, violation_city, amount, violation_description, violation_plate_number, violation_vehicle_brand, note, lessor_name, status, settled_at')
        .order('incident_date', { ascending: false })
        // incident_date ties are common (one report, many tickets); `id` keeps paging deterministic.
        .order('id')
        .range(offset, offset + limit - 1));
    } catch (error) {
      throw toServiceError(error, 'violationService.getRentalViolationCharges');
    }
  },

  /**
   * Moves charges through due → invoiced → settled.
   *
   * settled_at is stamped from the transition rather than the caller so the date a
   * lessor actually cleared a ticket cannot be back-dated from the client, and is
   * cleared again if the charge is reopened.
   */
  updateRentalViolationChargeStatus: async (
    chargeIds: string[],
    status: 'due' | 'invoiced' | 'settled',
  ) => {
    if (chargeIds.length === 0) return;
    const nowIso = new Date().toISOString();
    for (let i = 0; i < chargeIds.length; i += 100) {
      const chunk = chargeIds.slice(i, i + 100);
      const { error } = await supabase
        .from(RENTAL_CHARGE_TABLE)
        .update({
          status,
          settled_at: status === 'settled' ? nowIso : null,
          updated_at: nowIso,
        })
        .in('id', chunk);
      if (error) throw toServiceError(error, 'violationService.updateRentalViolationChargeStatus');
    }
  },

  deleteRentalViolationCharges: async (chargeIds: string[]) => {
    if (chargeIds.length === 0) return;
    for (let i = 0; i < chargeIds.length; i += 100) {
      const { error } = await supabase.from(RENTAL_CHARGE_TABLE).delete().in('id', chargeIds.slice(i, i + 100));
      if (error) throw toServiceError(error, 'violationService.deleteRentalViolationCharges');
    }
  },

  deleteViolationReviews: async (reviewIds: string[]) => {
    if (reviewIds.length === 0) return;
    for (let i = 0; i < reviewIds.length; i += 100) {
      const { error } = await supabase.from(VIOLATION_REVIEW_TABLE).delete().in('id', reviewIds.slice(i, i + 100));
      if (error) throw toServiceError(error, 'violationService.deleteViolationReviews');
    }
  },

  transferAssignedViolationReviews: async (reviewIds: string[]) => {
    const { data, error } = await supabase.rpc('transfer_assigned_violation_reviews', {
      p_review_ids: reviewIds,
    });
    if (error) throw toServiceError(error, 'violationService.transferAssignedViolationReviews');
    return Number(data) || 0;
  },

  getViolations: async () => {
    // A flat `.limit(500)` hid every fine past the newest 500; page them all.
    try {
      return await fetchAllPages(async (offset, limit) => await supabase
        .from('external_deductions')
        .select('id, employee_id, amount, incident_date, apply_month, approval_status, payment_status, payment_date, payroll_note, note, linked_advance_id, violation_number, violation_time, violation_city, violation_description, violation_plate_number, violation_vehicle_brand, employees:employee_id(name, national_id)')
        .eq('type', 'fine')
        .order('created_at', { ascending: false })
        // created_at ties on bulk imports; `id` keeps offset paging deterministic.
        .order('id', { ascending: false })
        .range(offset, offset + limit - 1));
    } catch (error) {
      throw toServiceError(error, 'violationService.getViolations');
    }
  },

  getRentalVehiclePlates: async () => {
    const { data, error } = await supabase
      .from('vehicle_rental_assignments')
      .select('lessor_name, start_date, end_date, vehicles!inner(plate_number, plate_number_en, type)')
      .eq('vehicles.type', 'motorcycle');
    if (error) throw toServiceError(error, 'violationService.getRentalVehiclePlates');
    type RentalRow = {
      lessor_name: string;
      start_date: string;
      end_date: string | null;
      vehicles: { plate_number: string | null; plate_number_en: string | null; type: string } | null;
    };
    return ((data ?? []) as unknown as RentalRow[]).map((rental) => ({
      plate_number: rental.vehicles?.plate_number ?? null,
      plate_number_en: rental.vehicles?.plate_number_en ?? null,
      rental_lessor_name: rental.lessor_name,
      rental_start_date: rental.start_date,
      rental_end_date: rental.end_date,
    }));
  },

  findVehiclesByPlateQuery: async (q: string) => {
    const safeQ = sanitizePostgrestOrValue(q);
    if (!safeQ) return [];
    const { data, error } = await supabase
      .from('vehicles')
      .select('id, plate_number, plate_number_en, brand, type')
      .or(`plate_number.ilike.%${safeQ}%,plate_number_en.ilike.%${safeQ}%`)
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
    if (vehicleIds.length === 0) return [];
    const chunks = Array.from({ length: Math.ceil(vehicleIds.length / 100) }, (_, i) => vehicleIds.slice(i * 100, (i + 1) * 100));
    const results = await Promise.all(chunks.map(async (chunk) => {
      const { data, error } = await supabase
        .from('vehicle_assignments')
        .select('id, vehicle_id, employee_id, start_date, start_at, returned_at, end_date, employees(id, name, national_id), vehicles(plate_number, brand, type)')
        .in('vehicle_id', chunk)
        .order('start_at', { ascending: false });
      if (error) throw toServiceError(error, 'violationService.getAssignmentsByVehicleIds');
      return data ?? [];
    }));
    return results.flat();
  },

  getExistingFineDeductions: async (employeeIds: string[], incidentDate: string, applyMonth: string) => {
    if (employeeIds.length === 0) return [];
    const chunks = Array.from({ length: Math.ceil(employeeIds.length / 100) }, (_, i) => employeeIds.slice(i * 100, (i + 1) * 100));
    const results = await Promise.all(chunks.map(async (chunk) => {
      const { data, error } = await supabase
        .from('external_deductions')
        .select('id, employee_id, amount')
        .eq('type', 'fine')
        .in('employee_id', chunk)
        .eq('incident_date', incidentDate)
        .eq('apply_month', applyMonth);
      if (error) throw toServiceError(error, 'violationService.getExistingFineDeductions');
      return data ?? [];
    }));
    return results.flat();
  },

  createFineDeduction: async (payload: Record<string, unknown>) => {
    const { data, error } = await supabase.from('external_deductions').insert(payload as unknown as TablesInsert<'external_deductions'>).select('id').single();
    if (error) throw toServiceError(error, 'violationService.createFineDeduction');
    return data;
  },

  /** Ticket numbers already stored, so importing the same report twice is a no-op. */
  getExistingViolationNumbers: async (): Promise<Set<string>> => {
    // Every review row counts, not just pending ones. A transferred row only
    // still exists because its deduction or rental charge is live (the FK
    // cascades it away otherwise), so it is a genuine duplicate — and it holds
    // the UNIQUE(violation_number) slot regardless, so reporting it as importable
    // would just produce a conflict the user cannot act on. Rental charges are
    // included because a violation billed to a lessor never becomes a deduction
    // and would otherwise look unimported forever.
    // Each table is paged past PostgREST's 1000-row cap — a truncated read
    // would report already-imported tickets as new.
    type NumberRow = { violation_number: string | null };
    const pageNumbers = async (
      context: string,
      fetchPage: (offset: number, limit: number) => PromiseLike<{ data: NumberRow[] | null; error: unknown }>,
    ) => {
      try {
        return await fetchAllPages<NumberRow>(async (offset, limit) => await fetchPage(offset, limit));
      } catch (error) {
        throw toServiceError(error, context);
      }
    };
    const [staged, reviews, rentalCharges] = await Promise.all([
      pageNumbers('violationService.getExistingViolationNumbers.staged', (offset, limit) => supabase
        .from('external_deductions').select('violation_number').eq('type', 'fine').not('violation_number', 'is', null)
        .order('id').range(offset, offset + limit - 1)),
      pageNumbers('violationService.getExistingViolationNumbers.reviews', (offset, limit) => supabase
        .from(VIOLATION_REVIEW_TABLE).select('violation_number').not('violation_number', 'is', null)
        .order('id').range(offset, offset + limit - 1)),
      pageNumbers('violationService.getExistingViolationNumbers.rentalCharges', (offset, limit) => supabase
        .from(RENTAL_CHARGE_TABLE).select('violation_number').not('violation_number', 'is', null)
        .order('id').range(offset, offset + limit - 1)),
    ]);
    const numbers = [...staged, ...reviews, ...rentalCharges]
      .map((row) => row.violation_number)
      .filter((number): number is string => Boolean(number));
    return new Set(numbers);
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

  deleteAdvanceById: async (id: string) => {
    const { data, error } = await supabase.from('advances').delete().eq('id', id).select('id');
    if (error) throw toServiceError(error, 'violationService.deleteAdvanceById');
    // RLS can turn a refused delete into zero rows without an error.
    if (!data?.length) throw new Error('Advance was not deleted');
  },

  createSingleInstallment: async (payload: Record<string, unknown>) => {
    const { error } = await supabase.from('advance_installments').insert(payload as unknown as TablesInsert<'advance_installments'>);
    if (error) throw toServiceError(error, 'violationService.createSingleInstallment');
  },
};
