import { appService } from '@services/appService';
import { orderService } from '@services/orderService';
import { buildAppsOverview } from '@modules/apps/lib/appsModel';
import type { Json } from '@services/supabase/types';

export const appsPageService = {
  getAppsOverview: async (monthYear: string) => {
    const [apps, orderRows, assignments] = await Promise.all([
      appService.getMonthlyApps(monthYear),
      orderService.getMonthOrdersForOverview(monthYear),
      appService.getActiveAssignmentsWithEmployees(),
    ]);

    const overview = buildAppsOverview(
      apps as Array<{
        id: string;
        name: string;
        name_en: string | null;
        brand_color: string;
        text_color: string;
        is_active: boolean;
        is_active_this_month?: boolean;
        custom_columns?: Json | null;
        work_type?: 'orders' | 'shift' | 'hybrid' | null;
        logo_url?: string | null;
      }>,
      orderRows,
      assignments,
    );
    return { overview, assignments, orderRows };
  },
};
