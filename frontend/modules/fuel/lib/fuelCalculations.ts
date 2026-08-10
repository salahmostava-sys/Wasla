
type MonthlyRowLike = { employee_name: string; km_total: number; fuel_cost: number; orders_count: number };
type DailyRowLike = { km_total: number; fuel_cost: number; employee?: { name: string } };

/**
 * Formats a km/fuel figure for display in a grid cell.
 *
 * القيم تُجمَع من أعمدة `numeric`، وجمع الكسور ينتج أرقاماً مثل
 * `0.30000000000000004` كانت تُعرض كما هي داخل خانة عرضها ٤٠ بكسل.
 * القصّ على منزلتين ثم `Number` يُسقط الضجيج ولا يُظهر أصفاراً زائدة.
 */
export const formatFuelNumber = (value: number): string =>
  Number(value.toFixed(2)).toLocaleString('en-US', { maximumFractionDigits: 2 });

export const filterMonthlyRows = <T extends MonthlyRowLike>(rows: T[], search: string): T[] =>
  rows.filter((row) => !search || row.employee_name.toLowerCase().includes(search.toLowerCase()));

export const filterDailyRows = <T extends DailyRowLike>(rows: T[], search: string): T[] =>
  rows.filter((row) => !search || (row.employee?.name ?? '').toLowerCase().includes(search.toLowerCase()));

export const calcMonthlyStats = <T extends MonthlyRowLike>(rows: T[]) => {
  const totalKm = rows.reduce((sum, row) => sum + row.km_total, 0);
  const totalFuel = rows.reduce((sum, row) => sum + row.fuel_cost, 0);
  const totalOrders = rows.reduce((sum, row) => sum + row.orders_count, 0);
  const avgCostPerKm = totalKm > 0 ? totalFuel / totalKm : 0;
  return { totalKm, totalFuel, totalOrders, avgCostPerKm };
};

