import { isCustomColumnAddition, type CustomColumnType } from '@shared/lib/customColumns';

export type PayrollColumnType = CustomColumnType | 'neutral';
export type SalaryCustomColumn = {
  appName?: string;
  key?: string;
  label?: string;
  fullKey: string;
  columnType: CustomColumnType;
};
export type PayrollColumnTone = {
  name: 'positive' | 'destructive' | 'neutral';
  headerClass: string;
  cellClass: string;
  footerClass: string;
};

const POSITIVE_COLUMN_TONE: PayrollColumnTone = {
  name: 'positive',
  headerClass: '!bg-success/[0.10]',
  cellClass: '!bg-success/[0.06]',
  footerClass: '!bg-success/[0.10]',
};

const DEDUCTION_COLUMN_TONE: PayrollColumnTone = {
  name: 'destructive',
  headerClass: '!bg-destructive/[0.10]',
  cellClass: '!bg-destructive/[0.06]',
  footerClass: '!bg-destructive/[0.10]',
};

const NEUTRAL_COLUMN_TONE: PayrollColumnTone = {
  name: 'neutral',
  headerClass: '',
  cellClass: '',
  footerClass: '',
};

export const getPayrollColumnTone = (type: PayrollColumnType): PayrollColumnTone => {
  if (isCustomColumnAddition(type)) return POSITIVE_COLUMN_TONE;
  if (type === 'deduction') return DEDUCTION_COLUMN_TONE;
  return NEUTRAL_COLUMN_TONE;
};

export const salaryTableHeaderFrozenClass = 'px-2 py-1 text-xs font-bold text-foreground whitespace-nowrap border border-border/40 bg-card text-start sticky z-20';
export const salaryTableHeaderClass = 'min-w-[5.75rem] px-2 py-1 text-xs font-bold text-foreground whitespace-nowrap border border-border/40 bg-card text-center';
export const salaryTableCellClass = 'px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-center border border-border/40 text-foreground outline-hidden focus:ring-2 focus:ring-primary focus:ring-inset focus:z-20 cursor-pointer select-none';
export const salaryTableFooterCellClass = 'px-2 py-1 text-xs font-bold whitespace-nowrap text-center border border-border/40 bg-muted/60 text-foreground';

export const salaryTableFrozenWidth = { index: 36, name: 220, jobTitle: 128, nationalId: 104 } as const;
export const salaryTableFrozenLeft = {
  index: 0,
  name: salaryTableFrozenWidth.index,
  jobTitle: salaryTableFrozenWidth.index + salaryTableFrozenWidth.name,
  nationalId: salaryTableFrozenWidth.index + salaryTableFrozenWidth.name + salaryTableFrozenWidth.jobTitle,
} as const;

export const fixedSalaryColumnWidth = (width: number) => ({ width, minWidth: width, maxWidth: width });

export type SalaryTableTotals = {
  platformOrders: Record<string, number>;
  platformShiftDays: Record<string, number>;
  platformSalariesTotals: Record<string, number>;
  customColTotals: Record<string, number>;
  totalOrders: number;
  totalShiftDays: number;
  platformSalaries: number;
  platformIncome: number;
  workDaysSum: number;
  fuelCost: number;
  kilometers: number;
  incentives: number;
  sickAllowance: number;
  totalAdditions: number;
  totalWithSalary: number;
  advance: number;
  externalDed: number;
  violations: number;
  totalDed: number;
  net: number;
  transfer: number;
  remaining: number;
};
