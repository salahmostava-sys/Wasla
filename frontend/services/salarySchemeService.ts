import type { SchemeType } from '@services/types/salaryScheme';
import { supabase } from '@services/supabase/client';
import type { Json } from '@services/supabase/types';
import { toServiceError } from '@services/serviceError';
import { isMissingRpcError } from '@services/missingRpc';

interface SchemePayload {
  name: string;
  scheme_type: SchemeType;
  contract_rule?: Json | null;
  monthly_amount: number | null;
  target_orders: number | null;
  target_bonus: number | null;
}

interface TierInsertPayload {
  scheme_id: string;
  from_orders: number;
  to_orders: number | null;
  price_per_order: number;
  tier_order: number;
  tier_type: 'total_multiplier' | 'fixed_amount' | 'base_plus_incremental' | 'per_order_band';
  incremental_threshold: number | null;
  incremental_price: number | null;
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

  updateScheme: async (schemeId: string, payload: SchemePayload) => {
    const { error } = await supabase.from('salary_schemes').update(payload).eq('id', schemeId);
    if (error) throw toServiceError(error, 'salarySchemeService.updateScheme');
  },

  createScheme: async (payload: SchemePayload) => {
    const { data, error } = await supabase.from('salary_schemes').insert(payload).select('id').single();
    if (error) throw toServiceError(error, 'salarySchemeService.createScheme');
    return data;
  },

  deleteSchemeTiers: async (schemeId: string) => {
    const { error } = await supabase.from('salary_scheme_tiers').delete().eq('scheme_id', schemeId);
    if (error) throw toServiceError(error, 'salarySchemeService.deleteSchemeTiers');
  },

  insertSchemeTiers: async (payload: TierInsertPayload[]) => {
    const { error } = await supabase.from('salary_scheme_tiers').insert(payload);
    if (error) throw toServiceError(error, 'salarySchemeService.insertSchemeTiers');
  },

  saveSchemeWithTiers: async (params: {
    schemeId?: string;
    payload: SchemePayload;
    tiers: Omit<TierInsertPayload, 'scheme_id'>[];
    assignAppId?: string | null;
  }): Promise<string> => {
    const { schemeId, payload, tiers, assignAppId } = params;
    const { data, error } = await supabase.rpc('save_salary_scheme_with_tiers' as never, {
      p_scheme_id: schemeId ?? null,
      p_name: payload.name,
      p_scheme_type: payload.scheme_type,
      p_contract_rule: payload.contract_rule ?? null,
      p_monthly_amount: payload.monthly_amount,
      p_target_orders: payload.target_orders,
      p_target_bonus: payload.target_bonus,
      p_tiers: payload.scheme_type === 'order_based' ? tiers : [],
      p_assign_app_id: !schemeId && assignAppId ? assignAppId : null,
    } as never);

    if (!error && typeof data === 'string') {
      return data;
    }
    if (error && !isMissingRpcError(error)) {
      throw toServiceError(error, 'salarySchemeService.saveSchemeWithTiers');
    }

    // Fallback while migration 20261213180000 is not yet applied.
    let savedId = schemeId;
    if (schemeId) {
      await salarySchemeService.updateScheme(schemeId, payload);
      await salarySchemeService.deleteSchemeTiers(schemeId);
    } else {
      const created = await salarySchemeService.createScheme(payload);
      savedId = created.id;
    }
    if (savedId && payload.scheme_type === 'order_based' && tiers.length > 0) {
      await salarySchemeService.insertSchemeTiers(
        tiers.map((draft) => ({ ...draft, scheme_id: savedId })),
      );
    }
    if (!schemeId && assignAppId && savedId) {
      const { error: assignErr } = await supabase.from('apps').update({ scheme_id: savedId }).eq('id', assignAppId);
      if (assignErr) throw toServiceError(assignErr, 'salarySchemeService.saveSchemeWithTiers.assignApp');
    }
    return savedId ?? '';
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
