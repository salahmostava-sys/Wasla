import { supabase } from '@services/supabase/client';
import { handleSupabaseError } from '@services/serviceError';
import { salaryService, type SalaryPreviewRow } from '@services/salaryService';
import { tl } from '@app/i18n/literals';

export type TransactionType = 'revenue' | 'expense';

export interface FinanceTransaction {
  id: string;
  type: TransactionType;
  category: string;
  description: string | null;
  amount: number;
  month_year: string;
  date: string;
  is_auto: boolean;
  reference_type: string | null;
  reference_id: string | null;
  notes: string | null;
  created_at: string;
}

export interface CreateTransactionInput {
  type: TransactionType;
  category: string;
  description?: string;
  amount: number;
  month_year: string;
  date: string;
  notes?: string;
}

export interface FinancePlatformStat {
  appId: string;
  name: string;
  orders: number;
  salary: number;
  revenue: number;
}

export interface FinancePlatformStats {
  platforms: FinancePlatformStat[];
  totalSalaries: number;
}

type DailyOrderPlatformRow = {
  app_id: string;
  orders_count: number;
  apps: { name: string } | null;
};

const DAILY_ORDERS_PAGE_SIZE = 1000;

function getMonthBounds(monthYear: string): { from: string; to: string } {
  const [year, month] = monthYear.split('-');
  const from = `${year}-${month}-01`;
  const lastDay = new Date(Number(year), Number(month), 0).getDate();
  const to = `${year}-${month}-${String(lastDay).padStart(2, '0')}`;
  return { from, to };
}

async function getDailyOrders(from: string, to: string): Promise<DailyOrderPlatformRow[]> {
  const allOrders: DailyOrderPlatformRow[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from('daily_orders')
      .select('app_id, orders_count, apps(name)')
      .gte('date', from)
      .lte('date', to)
      .range(offset, offset + DAILY_ORDERS_PAGE_SIZE - 1);
    if (error) handleSupabaseError(error, 'financeService.getPlatformStats.dailyOrders');

    const page = (data ?? []) as DailyOrderPlatformRow[];
    allOrders.push(...page);
    if (page.length < DAILY_ORDERS_PAGE_SIZE) break;
    offset += DAILY_ORDERS_PAGE_SIZE;
  }

  return allOrders;
}

function aggregatePlatformOrders(
  orders: DailyOrderPlatformRow[],
): Map<string, { name: string; orders: number; appId: string }> {
  const platformMap = new Map<string, { name: string; orders: number; appId: string }>();
  for (const row of orders) {
    const name = row.apps?.name ?? row.app_id;
    const existing = platformMap.get(name) ?? { name, orders: 0, appId: row.app_id };
    existing.orders += row.orders_count ?? 0;
    platformMap.set(name, existing);
  }
  return platformMap;
}

function aggregateSalaryPreview(preview: SalaryPreviewRow[]): {
  platformSalaryMap: Map<string, number>;
  totalSalaries: number;
} {
  const platformSalaryMap = new Map<string, number>();
  let totalSalaries = 0;

  for (const row of preview) {
    totalSalaries += Number(row.net_salary ?? 0);
    for (const platform of row.platform_breakdown ?? []) {
      platformSalaryMap.set(
        platform.app_name,
        (platformSalaryMap.get(platform.app_name) ?? 0) + (platform.earnings ?? 0),
      );
    }
  }

  return { platformSalaryMap, totalSalaries };
}

async function getRevenueRows(monthYear: string): Promise<Array<{ description: string | null; amount: number }>> {
  const { data, error } = await supabase
    .from('finance_transactions')
    .select('description, amount')
    .eq('month_year', monthYear)
    .eq('type', 'revenue');
  if (error) handleSupabaseError(error, 'financeService.getPlatformStats.revenue');
  return data ?? [];
}

function matchPlatformRevenue(
  platformMap: Map<string, { name: string; orders: number; appId: string }>,
  revenueRows: Array<{ description: string | null; amount: number }>,
): Map<string, number> {
  const platformRevenueMap = new Map<string, number>();
  for (const row of revenueRows) {
    const description = (row.description ?? '').toLowerCase();
    for (const [name] of platformMap) {
      if (description.includes(name.toLowerCase())) {
        platformRevenueMap.set(name, (platformRevenueMap.get(name) ?? 0) + (row.amount ?? 0));
      }
    }
  }
  return platformRevenueMap;
}

function buildPlatformStats(
  platformMap: Map<string, { name: string; orders: number; appId: string }>,
  platformSalaryMap: Map<string, number>,
  platformRevenueMap: Map<string, number>,
  totalSalaries: number,
): FinancePlatformStats {
  const platforms = [...platformMap.values()]
    .map((platform) => ({
      ...platform,
      salary: platformSalaryMap.get(platform.name) ?? 0,
      revenue: platformRevenueMap.get(platform.name) ?? 0,
    }))
    .sort((a, b) => b.orders - a.orders);
  return { platforms, totalSalaries };
}

export const financeService = {
  carryOverExpenses: async (sourceMonth: string, monthLabel: string): Promise<number> => {
    const { data, error } = await supabase.rpc('carry_over_finance_expenses', {
      p_source_month: sourceMonth,
      p_month_label: monthLabel,
    });
    if (error) handleSupabaseError(error, 'financeService.carryOverExpenses');
    return data;
  },

  getByMonth: async (monthYear: string) => {
    const { data, error } = await supabase
      .from('finance_transactions')
      .select('id, type, category, description, amount, month_year, date, is_auto, reference_type, reference_id, notes, created_at')
      .eq('month_year', monthYear)
      .order('date', { ascending: false });
    if (error) handleSupabaseError(error, 'financeService.getByMonth');
    return (data ?? []) as FinanceTransaction[];
  },

  create: async (input: CreateTransactionInput) => {
    const { data, error } = await supabase
      .from('finance_transactions')
      .insert({
        type: input.type,
        category: input.category,
        description: input.description || null,
        amount: input.amount,
        month_year: input.month_year,
        date: input.date,
        notes: input.notes || null,
        is_auto: false,
      })
      .select()
      .single();
    if (error) handleSupabaseError(error, 'financeService.create');
    return data;
  },

  update: async (id: string, input: Partial<CreateTransactionInput>) => {
    const { error } = await supabase
      .from('finance_transactions')
      .update(input)
      .eq('id', id);
    if (error) handleSupabaseError(error, 'financeService.update');
  },

  delete: async (id: string) => {
    const { error } = await supabase
      .from('finance_transactions')
      .delete()
      .eq('id', id);
    if (error) handleSupabaseError(error, 'financeService.delete');
  },

  /** Combines platform orders, authoritative salary preview, and finance revenue. */
  getPlatformStats: async (monthYear: string): Promise<FinancePlatformStats> => {
    const { from, to } = getMonthBounds(monthYear);
    const orders = await getDailyOrders(from, to);
    const platformMap = aggregatePlatformOrders(orders);
    const preview = await salaryService.getSalaryPreviewForMonth(monthYear);
    const { platformSalaryMap, totalSalaries } = aggregateSalaryPreview(preview);
    const revenueRows = await getRevenueRows(monthYear);
    const platformRevenueMap = matchPlatformRevenue(platformMap, revenueRows);
    return buildPlatformStats(platformMap, platformSalaryMap, platformRevenueMap, totalSalaries);
  },

  /** Sync salaries as auto-expenses for a month based on actual engine preview */
  syncSalariesAsExpenses: async (monthYear: string) => {
    // Get all salaries computed by the salary engine
    const previewData = await salaryService.getSalaryPreviewForMonth(monthYear);
    const totalSalaries = previewData.reduce((s, r) => s + (Number(r.net_salary) || 0), 0);
    
    if (totalSalaries <= 0) return;

    // Upsert auto salary expense
    const { error } = await supabase
      .from('finance_transactions')
      .upsert({
        type: 'expense' as const,
        category: 'رواتب',
        description: tl('إجمالي رواتب شهر {{monthYear}}', { monthYear }),
        amount: totalSalaries,
        month_year: monthYear,
        date: `${monthYear}-28`,
        is_auto: true,
        reference_type: 'salaries',
        notes: `${previewData.length} موظف — تم المزامنة تلقائياً بناءً على حاسبة الرواتب`,
      }, { onConflict: 'id' })
      .select('id')
      .single();

    // If upsert fails (no existing auto record), try insert fresh
    if (error) {
      // Delete old auto salary entries for this month first
      await supabase
        .from('finance_transactions')
        .delete()
        .eq('month_year', monthYear)
        .eq('is_auto', true)
        .eq('reference_type', 'salaries');

      const { error: insertErr } = await supabase
        .from('finance_transactions')
        .insert({
          type: 'expense',
          category: 'رواتب',
          description: tl('إجمالي رواتب شهر {{monthYear}}', { monthYear }),
          amount: totalSalaries,
          month_year: monthYear,
          date: `${monthYear}-28`,
          is_auto: true,
          reference_type: 'salaries',
          notes: `${previewData.length} موظف — تم المزامنة تلقائياً بناءً على حاسبة الرواتب`,
        });
      if (insertErr) handleSupabaseError(insertErr, 'financeService.syncSalariesAsExpenses.insert');
    }
  },

  /** Get monthly summary */
  getMonthlySummary: async (monthYear: string) => {
    const rows = await financeService.getByMonth(monthYear);
    const revenue = rows.filter(r => r.type === 'revenue').reduce((s, r) => s + r.amount, 0);
    const expenses = rows.filter(r => r.type === 'expense').reduce((s, r) => s + r.amount, 0);
    return { revenue, expenses, balance: revenue - expenses, transactions: rows };
  },
};
