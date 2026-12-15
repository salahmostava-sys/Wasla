import type { SchemeType } from '@services/types/salaryScheme';
import { supabase } from '@services/supabase/client';
import type { Json } from '@services/supabase/types';
import { tl } from '@app/i18n/literals';
import { ServiceError, toServiceError } from '@services/serviceError';
import { isMissingRpcError } from '@services/missingRpc';

function requireSavedSchemeId(data: unknown, error: unknown): string {
  if (isMissingRpcError(error)) {
    throw new ServiceError(tl('حفظ مخطط الرواتب غير متاح حتى يتم تحديث قاعدة البيانات.'), error);
  }
  if (error) throw toServiceError(error, 'salarySchemeService.saveSchemeWithTiers');
  if (typeof data !== 'string' || !data.trim()) {
    throw new ServiceError(tl('تعذّر تأكيد الحفظ. حدّث الصفحة للتحقق قبل إعادة المحاولة.'));
  }
  return data;
}

interface SchemePayload {
  name: string;
  scheme_type: SchemeType;
  contract_rule?: Json | null;
  monthly_amount: number | null;
  target_orders: number | null;
  target_bonus: number | null;
}

interface TierInsertPayload {
  from_orders: number;
  to_orders: number | null;
  price_per_order: number;
  tier_order: number;
  tier_type: 'total_multiplier' | 'fixed_amount' | 'base_plus_incremental' | 'per_order_band';
  incremental_threshold: number | null;
  incremental_price: number | null;
}

function initialPlatformId(schemeId?: string, assignAppId?: string | null) {
  return !schemeId && assignAppId ? assignAppId : null;
}

export const salarySchemeService = {
  getSchemes: async () => {
    const { data, error } = await supabase.from('salary_schemes').select('*').order('created_at', { ascending: false });
    if (error) throw toServiceError(error, 'salarySchemeService.getSchemes');
    return data ?? [];
  },

  getTiers: async () => {
    const { data, error } = await supabase.from('salary_scheme_tiers').select('*').order('tier_order');
    if (error) throw toServiceError(error, 'salarySchemeService.getTiers');
    return data ?? [];
  },

  getSnapshots: async () => {
    const { data, error } = await supabase.from('scheme_month_snapshots').select('scheme_id, month_year');
    if (error) throw toServiceError(error, 'salarySchemeService.getSnapshots');
    return data ?? [];
  },

  saveSchemeWithTiers: async (params: {
    schemeId?: string;
    payload: SchemePayload;
    tiers: TierInsertPayload[];
    assignAppId?: string | null;
  }): Promise<string> => {
    const { schemeId, payload, tiers, assignAppId } = params;
    const { data, error }: { data: unknown; error: unknown } = await supabase.rpc('save_salary_scheme_with_tiers' as never, {
      p_scheme_id: schemeId ?? null,
      p_name: payload.name,
      p_scheme_type: payload.scheme_type,
      p_contract_rule: payload.contract_rule ?? null,
      p_monthly_amount: payload.monthly_amount,
      p_target_orders: payload.target_orders,
      p_target_bonus: payload.target_bonus,
      p_tiers: payload.scheme_type === 'order_based' ? tiers : [],
      p_assign_app_id: initialPlatformId(schemeId, assignAppId),
    } as never);

    return requireSavedSchemeId(data, error);
  },

  updateSchemeStatus: async (schemeId: string, status: 'active' | 'archived') => {
    const { error } = await supabase.from('salary_schemes').update({ status }).eq('id', schemeId);
    if (error) throw toServiceError(error, 'salarySchemeService.updateSchemeStatus');
  },

  upsertSnapshot: async (schemeId: string, monthYear: string, snapshot: Json) => {
    const { error } = await supabase
      .from('scheme_month_snapshots')
      .upsert({ scheme_id: schemeId, month_year: monthYear, snapshot }, { onConflict: 'scheme_id,month_year' });
    if (error) throw toServiceError(error, 'salarySchemeService.upsertSnapshot');
  },

  deleteSnapshot: async (schemeId: string, monthYear: string) => {
    const { error } = await supabase.from('scheme_month_snapshots').delete().eq('scheme_id', schemeId).eq('month_year', monthYear);
    if (error) throw toServiceError(error, 'salarySchemeService.deleteSnapshot');
  },
};
