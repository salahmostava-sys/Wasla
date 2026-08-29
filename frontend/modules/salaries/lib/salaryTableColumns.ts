import { isCustomColumnAddition, type CustomColumn } from '@shared/lib/customColumns';
import { salaryTableFrozenWidth } from '../components/salaryTableLayout';

export const SALARY_COLUMN_IDS = {
  index: 'index',
  employeeName: 'employeeName',
  jobTitle: 'jobTitle',
  nationalId: 'nationalId',
  platformIncome: 'platformIncome',
  workDays: 'workDays',
  fuelCost: 'fuelCost',
  kilometers: 'kilometers',
  totalPlatformOrders: 'totalPlatformOrders',
  platformSalaries: 'platformSalaries',
  incentives: 'incentives',
  sickAllowance: 'sickAllowance',
  totalWithSalary: 'totalWithSalary',
  advanceDeduction: 'advanceDeduction',
  violationDeduction: 'violationDeduction',
  totalDeductions: 'totalDeductions',
  netSalary: 'netSalary',
  transfer: 'transfer',
  remaining: 'remaining',
  paymentMethod: 'paymentMethod',
  actions: 'actions',
} as const;

export type SalaryColumnGroup =
  | 'identity'
  | 'monthly'
  | 'platforms'
  | 'baseSalary'
  | 'additions'
  | 'deductions'
  | 'entitlement'
  | 'payment'
  | 'actions';

export type SalaryTableColumnDefinition = {
  id: string;
  label: string;
  labelEn: string;
  group: SalaryColumnGroup;
  mandatory?: boolean;
  sticky?: boolean;
  width?: number;
};

const fixedColumn = (
  id: string,
  labels: readonly [arabic: string, english: string],
  group: SalaryColumnGroup,
  options: Pick<SalaryTableColumnDefinition, 'mandatory' | 'sticky' | 'width'> = {},
): SalaryTableColumnDefinition => ({ id, label: labels[0], labelEn: labels[1], group, ...options });

export const platformSalaryColumnId = (platform: string) => `platform:${platform}`;
export const customSalaryColumnId = (fullKey: string) => `custom:${fullKey}`;

export function buildSalaryTableColumns(
  platforms: string[],
  appCustomColumns: Record<string, CustomColumn[]>,
): SalaryTableColumnDefinition[] {
  const customColumns = platforms.flatMap((platform) =>
    (appCustomColumns[platform] ?? []).map((column) => ({
      ...column,
      fullKey: `${platform}___${column.key}`,
      group: isCustomColumnAddition(column.column_type)
        ? 'additions' as const
        : 'deductions' as const,
    })),
  );
  const additions = customColumns.filter((column) => column.group === 'additions');
  const deductions = customColumns.filter((column) => column.group === 'deductions');

  return [
    fixedColumn(SALARY_COLUMN_IDS.index, ['#', '#'], 'identity', { sticky: true, width: salaryTableFrozenWidth.index }),
    fixedColumn(SALARY_COLUMN_IDS.employeeName, ['اسم المندوب', 'Rider name'], 'identity', {
      mandatory: true,
      sticky: true,
      width: salaryTableFrozenWidth.name,
    }),
    fixedColumn(SALARY_COLUMN_IDS.jobTitle, ['المسمى الوظيفي', 'Job title'], 'identity', { sticky: true, width: salaryTableFrozenWidth.jobTitle }),
    fixedColumn(SALARY_COLUMN_IDS.nationalId, ['رقم الهوية', 'National ID'], 'identity', { sticky: true, width: salaryTableFrozenWidth.nationalId }),
    fixedColumn(SALARY_COLUMN_IDS.platformIncome, ['دخل', 'Income'], 'monthly'),
    fixedColumn(SALARY_COLUMN_IDS.workDays, ['أيام العمل', 'Work days'], 'monthly'),
    fixedColumn(SALARY_COLUMN_IDS.fuelCost, ['البنزين', 'Fuel'], 'monthly'),
    fixedColumn(SALARY_COLUMN_IDS.kilometers, ['الكيلومترات', 'Kilometers'], 'monthly'),
    ...platforms.map((platform) => fixedColumn(platformSalaryColumnId(platform), [platform, platform], 'platforms')),
    fixedColumn(SALARY_COLUMN_IDS.totalPlatformOrders, ['إجمالي الطلبات', 'Total orders'], 'baseSalary'),
    fixedColumn(SALARY_COLUMN_IDS.platformSalaries, ['الراتب الأساسي', 'Base salary'], 'baseSalary'),
    fixedColumn(SALARY_COLUMN_IDS.incentives, ['حوافز', 'Incentives'], 'additions'),
    fixedColumn(SALARY_COLUMN_IDS.sickAllowance, ['إجازة مرضية', 'Sick leave'], 'additions'),
    ...additions.map((column) => fixedColumn(customSalaryColumnId(column.fullKey), [column.label, column.label], 'additions')),
    fixedColumn(SALARY_COLUMN_IDS.totalWithSalary, ['الإجمالي مع الراتب', 'Total with salary'], 'additions'),
    fixedColumn(SALARY_COLUMN_IDS.advanceDeduction, ['سلف', 'Advances'], 'deductions'),
    fixedColumn(SALARY_COLUMN_IDS.violationDeduction, ['مخالفات', 'Violations'], 'deductions'),
    ...deductions.map((column) => fixedColumn(customSalaryColumnId(column.fullKey), [column.label, column.label], 'deductions')),
    fixedColumn(SALARY_COLUMN_IDS.totalDeductions, ['إجمالي المستقطعات', 'Total deductions'], 'deductions'),
    fixedColumn(SALARY_COLUMN_IDS.netSalary, ['المستحق', 'Net salary'], 'entitlement'),
    fixedColumn(SALARY_COLUMN_IDS.transfer, ['المحوّل', 'Transferred'], 'payment'),
    fixedColumn(SALARY_COLUMN_IDS.remaining, ['المتبقي', 'Remaining'], 'payment'),
    fixedColumn(SALARY_COLUMN_IDS.paymentMethod, ['طريقة الصرف', 'Payment method'], 'payment'),
    fixedColumn(SALARY_COLUMN_IDS.actions, ['الإجراءات', 'Actions'], 'actions'),
  ];
}

const STICKY_COLUMNS = [
  SALARY_COLUMN_IDS.index,
  SALARY_COLUMN_IDS.employeeName,
  SALARY_COLUMN_IDS.jobTitle,
  SALARY_COLUMN_IDS.nationalId,
] as const;

export function getSalaryStickyOffsets(visibleColumnIds: ReadonlySet<string>): Partial<Record<typeof STICKY_COLUMNS[number], number>> {
  const widths: Record<typeof STICKY_COLUMNS[number], number> = {
    index: salaryTableFrozenWidth.index,
    employeeName: salaryTableFrozenWidth.name,
    jobTitle: salaryTableFrozenWidth.jobTitle,
    nationalId: salaryTableFrozenWidth.nationalId,
  };
  const offsets: Partial<Record<typeof STICKY_COLUMNS[number], number>> = {};
  let offset = 0;

  STICKY_COLUMNS.forEach((columnId) => {
    if (!visibleColumnIds.has(columnId)) return;
    offsets[columnId] = offset;
    offset += widths[columnId];
  });

  return offsets;
}
