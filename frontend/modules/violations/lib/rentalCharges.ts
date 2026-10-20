import { tl } from '@app/i18n/literals';
export type RentalChargeStatus = 'due' | 'invoiced' | 'settled';

export type RentalViolationCharge = {
  id: string;
  violation_number: string | null;
  incident_date: string;
  violation_time: string | null;
  violation_city: string | null;
  amount: number | string;
  violation_description: string | null;
  violation_plate_number: string | null;
  violation_vehicle_brand: string | null;
  note: string | null;
  lessor_name: string;
  status: string;
  settled_at: string | null;
};

export const RENTAL_CHARGE_STATUS_LABELS: Record<RentalChargeStatus, string> = {
  get due() { return tl('مستحقة على التأجير'); },
  get invoiced() { return tl('مُطالَب بها'); },
  get settled() { return tl('محصّلة'); },
};

/** Anything unrecognised is treated as outstanding — never as already collected. */
export const toRentalChargeStatus = (status: string): RentalChargeStatus =>
  (status === 'invoiced' || status === 'settled' ? status : 'due');

const chargeAmount = (charge: RentalViolationCharge) => Number(charge.amount) || 0;

export type LessorGroup = {
  lessorName: string;
  charges: RentalViolationCharge[];
  total: number;
  /** Still owed: what is left once collected charges are excluded. */
  outstanding: number;
  dueCount: number;
  settledCount: number;
};

/**
 * Groups charges by lessor, biggest outstanding balance first.
 *
 * The point of the screen is "who owes us what", so the company with the most money
 * still on the table sorts to the top rather than whichever name comes first
 * alphabetically or happened to be imported last.
 */
export function groupChargesByLessor(charges: RentalViolationCharge[]): LessorGroup[] {
  const groups = new Map<string, RentalViolationCharge[]>();
  for (const charge of charges) {
    const key = charge.lessor_name?.trim() || 'غير محددة';
    const existing = groups.get(key) ?? [];
    existing.push(charge);
    groups.set(key, existing);
  }

  return [...groups.entries()]
    .map(([lessorName, lessorCharges]) => {
      const settled = lessorCharges.filter((charge) => toRentalChargeStatus(charge.status) === 'settled');
      return {
        lessorName,
        charges: lessorCharges,
        total: lessorCharges.reduce((sum, charge) => sum + chargeAmount(charge), 0),
        outstanding: lessorCharges
          .filter((charge) => toRentalChargeStatus(charge.status) !== 'settled')
          .reduce((sum, charge) => sum + chargeAmount(charge), 0),
        dueCount: lessorCharges.length - settled.length,
        settledCount: settled.length,
      };
    })
    .sort((a, b) => b.outstanding - a.outstanding || b.total - a.total);
}

export function rentalChargeTotals(charges: RentalViolationCharge[]) {
  const outstanding = charges.filter((charge) => toRentalChargeStatus(charge.status) !== 'settled');
  return {
    count: charges.length,
    total: charges.reduce((sum, charge) => sum + chargeAmount(charge), 0),
    outstanding: outstanding.reduce((sum, charge) => sum + chargeAmount(charge), 0),
    outstandingCount: outstanding.length,
    lessorCount: new Set(charges.map((charge) => charge.lessor_name?.trim() || 'غير محددة')).size,
  };
}

/** Rows for `XLSX.utils.json_to_sheet`, so a lessor can be sent exactly what is owed. */
export function buildRentalChargeExportRows(charges: RentalViolationCharge[]) {
  return charges.map((charge) => ({
    'الشركة المأجرة': charge.lessor_name,
    'رقم المخالفة': charge.violation_number ?? '',
    'التاريخ': charge.incident_date,
    'الوقت': charge.violation_time ?? '',
    'المدينة': charge.violation_city ?? '',
    'المبلغ': Number(charge.amount) || 0,
    'الوصف': charge.violation_description ?? '',
    'رقم اللوحة': charge.violation_plate_number ?? '',
    'ماركة المركبة': charge.violation_vehicle_brand ?? '',
    'الحالة': RENTAL_CHARGE_STATUS_LABELS[toRentalChargeStatus(charge.status)],
    'ملاحظات': charge.note ?? '',
  }));
}
