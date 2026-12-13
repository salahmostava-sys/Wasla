import { supabase } from '@services/supabase/client';
import { toServiceError } from '@services/serviceError';
import { isMissingRpcError } from '@services/missingRpc';
import { fetchAllPages } from '@shared/lib/supabaseUtils';
import { monthBounds } from '@shared/lib/businessMonth';
import type { ShiftFilter } from '@shared/types/shifts';

export const shiftService = {
  /** Whether any shift was ever recorded for the app (guards switching it to hours mode). */
  hasAnyForApp: async (appId: string): Promise<boolean> => {
    const { count, error } = await supabase
      .from('daily_shifts')
      .select('id', { count: 'exact', head: true })
      .eq('app_id', appId);
    if (error) throw toServiceError(error, 'shiftService.hasAnyForApp');
    return (count ?? 0) > 0;
  },

  getAll: async () => {
    try {
      return await fetchAllPages(async (offset, limit, order) => await supabase
        .from('daily_shifts')
        .select('*')
        .order('date', { ascending: false })
        .order(order.column, { ascending: order.ascending })
        .range(offset, offset + limit - 1));
    } catch (error) {
      throw toServiceError(error, 'shiftService.getAll');
    }
  },

  /**
   * Every shift of the month, paged past PostgREST's 1000-row cap. The shifts grid
   * saves by replacing the whole month, so a truncated read would delete the rows
   * that were never loaded. date DESC keeps the old order; id breaks ties so pages
   * neither overlap nor skip rows.
   */
  getByMonth: async (monthYear: string, filters: Pick<ShiftFilter, 'employeeId' | 'appId'> = {}) => {
    const { from, to } = monthBounds(monthYear);
    try {
      return await fetchAllPages(async (offset, limit, order) => {
        let query = supabase
          .from('daily_shifts')
          .select('*, employees(name, name_en), apps(name, name_en, brand_color)')
          .gte('date', from)
          .lte('date', to);
        if (filters.employeeId) query = query.eq('employee_id', filters.employeeId);
        if (filters.appId) query = query.eq('app_id', filters.appId);
        return await query
          .order('date', { ascending: false })
          .order(order.column, { ascending: order.ascending })
          .range(offset, offset + limit - 1);
      });
    } catch (error) {
      throw toServiceError(error, 'shiftService.getByMonth');
    }
  },

  getMonthRaw: async (year: number, month: number) => {
    const { from, to } = monthBounds(`${year}-${String(month).padStart(2, '0')}`);
    try {
      return await fetchAllPages(async (offset, limit, order) => await supabase
        .from('daily_shifts')
        .select('employee_id, app_id, date, hours_worked')
        .gte('date', from)
        .lte('date', to)
        .order(order.column, { ascending: order.ascending })
        .range(offset, offset + limit - 1));
    } catch (error) {
      throw toServiceError(error, 'shiftService.getMonthRaw');
    }
  },

  upsert: async (employeeId: string, date: string, appId: string, hoursWorked: number, notes?: string) => {
    const { data, error } = await supabase
      .from('daily_shifts')
      .upsert(
        { 
          employee_id: employeeId, 
          date,
          app_id: appId, 
          hours_worked: hoursWorked,
          notes: notes || null
        },
        { onConflict: 'employee_id,app_id,date' }
      )
      .select()
      .single();
    if (error) throw toServiceError(error, 'shiftService.upsert');
    return data;
  },

  bulkUpsert: async (
    rows: { employee_id: string; app_id: string; date: string; hours_worked: number; notes?: string }[],
    chunkSize = 200
  ) => {
    let saved = 0;
    const failed: string[] = [];
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize).map((r) => ({
        employee_id: r.employee_id,
        app_id: r.app_id,
        date: r.date,
        hours_worked: r.hours_worked,
        notes: r.notes ?? null,
      }));
      const { error } = await supabase
        .from('daily_shifts')
        .upsert(chunk, { onConflict: 'employee_id,app_id,date' });
      if (error) throw toServiceError(error, 'shiftService.bulkUpsert');
      saved += chunk.length;
    }
    return { saved, failed };
  },

  delete: async (id: string) => {
    const { error } = await supabase.from('daily_shifts').delete().eq('id', id);
    if (error) throw toServiceError(error, 'shiftService.delete');
  },

  /**
   * Delete all shift rows for a given month and app.
   * Used before a full-sync upsert so absent/cleared cells are properly removed.
   */
  deleteByMonthAndApp: async (year: number, month: number, appId: string) => {
    const { from, to } = monthBounds(`${year}-${String(month).padStart(2, '0')}`);
    const { error } = await supabase
      .from('daily_shifts')
      .delete()
      .eq('app_id', appId)
      .gte('date', from)
      .lte('date', to);
    if (error) throw toServiceError(error, 'shiftService.deleteByMonthAndApp');
  },

  /**
   * Replace one app's shifts for a month in a single transaction
   * (replace_daily_shifts_month_for_app, 20261106100300). Until that migration is
   * applied, falls back to the old delete-then-upsert requests, which are not atomic.
   */
  replaceMonthForApp: async (
    year: number,
    month: number,
    appId: string,
    rows: { employee_id: string; date: string; hours_worked: number; notes?: string | null }[],
  ) => {
    const monthYear = `${year}-${String(month).padStart(2, '0')}`;
    const payload = rows.map((r) => ({
      employee_id: r.employee_id,
      date: r.date,
      hours_worked: r.hours_worked,
      notes: r.notes ?? null,
    }));
    const { data, error } = await supabase.rpc('replace_daily_shifts_month_for_app', {
      p_month_year: monthYear,
      p_app_id: appId,
      p_rows: payload,
    });
    if (!error) return { saved: Number(data ?? payload.length), atomic: true };
    if (!isMissingRpcError(error)) throw toServiceError(error, 'shiftService.replaceMonthForApp');

    await shiftService.deleteByMonthAndApp(year, month, appId);
    const result = payload.length > 0
      ? await shiftService.bulkUpsert(payload.map((r) => ({ ...r, app_id: appId, notes: r.notes ?? undefined })))
      : { saved: 0 };
    return { saved: result.saved, atomic: false };
  },

  getTotalHoursByEmployee: async (employeeId: string, monthYear: string) => {
    const { from, to } = monthBounds(monthYear);

    const { data, error } = await supabase
      .from('daily_shifts')
      .select('hours_worked')
      .eq('employee_id', employeeId)
      .gte('date', from)
      .lte('date', to)
      .gt('hours_worked', 0);
    if (error) throw toServiceError(error, 'shiftService.getTotalHoursByEmployee');

    // Exclude sentinel leave codes (-1, -2) even if a test mock omits `.gt()`.
    return data?.reduce((sum, row) => {
      const hours = Number(row.hours_worked ?? 0);
      return hours > 0 ? sum + hours : sum;
    }, 0) ?? 0;
  },
};
