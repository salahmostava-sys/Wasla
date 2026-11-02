import { supabase } from '@services/supabase/client';
import { toServiceError } from '@services/serviceError';
import { deleteDailyOrdersInMonth } from '@services/dailyOrdersDelete';

export const bulkDeleteService = {
  /**
   * حذف كل طلبات موظف في شهر معين
   */
  deleteEmployeeMonth: async (employeeId: string, monthYear: string) => {
    return deleteDailyOrdersInMonth({ employeeId }, monthYear, 'bulkDeleteService.deleteEmployeeMonth');
  },

  /**
   * حذف طلبات موظف على منصة معينة في شهر معين
   */
  deleteEmployeeAppMonth: async (employeeId: string, appId: string, monthYear: string) => {
    return deleteDailyOrdersInMonth({ employeeId, appId }, monthYear, 'bulkDeleteService.deleteEmployeeAppMonth');
  },

  /**
   * حذف كل طلبات منصة في شهر معين
   */
  deleteAppMonth: async (appId: string, monthYear: string) => {
    return deleteDailyOrdersInMonth({ appId }, monthYear, 'bulkDeleteService.deleteAppMonth');
  },

  /**
   * حذف كل طلبات يوم معين
   */
  deleteDay: async (date: string) => {
    const { error, count } = await supabase
      .from('daily_orders')
      .delete({ count: 'exact' })
      .eq('date', date);

    if (error) throw toServiceError(error, 'bulkDeleteService.deleteDay');
    return count || 0;
  },
};
