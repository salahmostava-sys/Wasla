export type NameMatchSuggestion = {
  id: string;
  name: string;
  similarity: number;
};

export type UnmatchedEmployeeName = {
  name: string;
  suggestions: NameMatchSuggestion[];
  bestSimilarity: number;
  reason: 'low-confidence' | 'not-found';
  rowIndexes?: number[];
};

export type NameMatchingOptions = {
  autoMatchThreshold?: number;
  suggestionThreshold?: number;
  maxSuggestions?: number;
};

export type EmployeeNameCandidate = { id: string; name: string };

export function buildFuelIoHeaders(dayArr: number[]): string[];

export function normalizePlate(value: unknown): string;

export type VehicleAssignmentHistoryRow = {
  employee_id: string;
  start_date: string;
  end_date: string | null;
  plate_number: string;
  /** English plate form — a fleet/fuel-card export usually identifies plates this way. */
  plate_number_en?: string | null;
};

export function resolveEmployeeForPlateOnDate(
  plate: string,
  date: string,
  history: VehicleAssignmentHistoryRow[],
): string | null;

export function findAssignmentsForPlate(
  plate: string,
  history: VehicleAssignmentHistoryRow[],
): VehicleAssignmentHistoryRow[];

export function inferFirstHolderBeforeRecords(
  plate: string,
  date: string,
  history: VehicleAssignmentHistoryRow[],
): { employeeId: string; assignmentStart: string } | null;

export function findBestMatch(
  searchName: string,
  candidates: EmployeeNameCandidate[],
  options?: NameMatchingOptions,
): {
  match: EmployeeNameCandidate | null;
  similarity: number;
  suggestions: NameMatchSuggestion[];
};

export function matchEmployeeNames(
  importedNames: string[],
  employees: EmployeeNameCandidate[],
  options?: NameMatchingOptions,
): {
  matched: Map<string, { id: string; name: string; similarity: number }>;
  unmatched: UnmatchedEmployeeName[];
};

export type PlateResolvedCell = {
  employeeId: string;
  date: string;
  value: number;
  row: number;
  plate: string;
  /** Present only when the day precedes every recorded handover and was inferred; holds that first handover's start date. */
  assumedFromStart?: string;
};

export type FuelPlateDayError = {
  row: number;
  plate: string;
  day: number;
  reason?: 'unknown_plate' | 'unassigned_on_date';
  coverage?: { start: string; end: string | null }[];
};

export type ParseFuelMatrixEmployee = { id: string; name: string; vehicle?: { plate_number?: string | null } | null };

export type ParseFuelMatrixParams = {
  matrix: unknown[][];
  dayArr: number[];
  year: number;
  month: number;
  employees: ParseFuelMatrixEmployee[];
  assignmentHistory?: VehicleAssignmentHistoryRow[];
};

export type ParseFuelMatrixResult =
  | { ok: false; code: 'empty_file' | 'header_mismatch' | 'no_rows'; detail?: { expected: number; actual: number } }
  | {
      ok: true;
      unmatched: UnmatchedEmployeeName[];
      matched: Map<string, { id: string; name: string; similarity: number }>;
      matrixByName: Map<string, { day: number; value: number }[]>;
      plateResolvedCells: PlateResolvedCell[];
      plateDayErrors: FuelPlateDayError[];
      errors: string[];
      nameRows: Map<string, number>;
    };

export function parseFuelMatrix(params: ParseFuelMatrixParams): ParseFuelMatrixResult;

export function buildDailyLookup(
  dailyRows: Array<{ employee_id: string; date: string; km_total: number; fuel_cost: number }>,
): Map<string, { km: number; fuel: number }>;

export type FuelImportRowPayload = {
  employee_id: string;
  date: string;
  km_total: number;
  fuel_cost: number;
  notes: string | null;
};

export function buildFuelImportRows(params: {
  matrixByName: Map<string, { day: number; value: number }[]>;
  nameMapping: Map<string, string>;
  plateResolvedCells: PlateResolvedCell[];
  metric: 'km' | 'fuel';
  year: number;
  month: number;
  dailyLookup: Map<string, { km: number; fuel: number }>;
}): FuelImportRowPayload[];
