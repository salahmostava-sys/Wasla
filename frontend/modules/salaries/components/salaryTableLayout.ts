export const salaryTableHeaderFrozenClass = 'px-2 py-1.5 text-xs font-bold text-foreground whitespace-nowrap border border-border/40 bg-card text-start sticky z-20';
export const salaryTableHeaderClass = 'min-w-[5.75rem] px-2 py-1.5 text-xs font-bold text-foreground whitespace-nowrap border border-border/40 bg-card text-center';
export const salaryTableCellClass = 'px-2 py-1 text-[13px] font-semibold whitespace-nowrap text-center border border-border/40 text-foreground';
export const salaryTableFooterCellClass = 'px-2 py-1.5 text-[13px] font-bold whitespace-nowrap text-center border border-border/40 bg-muted/60 text-foreground';

export const salaryTableFrozenWidth = { index: 36, name: 120, jobTitle: 96, nationalId: 104 } as const;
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
