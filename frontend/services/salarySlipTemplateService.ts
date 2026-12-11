import { supabase } from './supabase/client';
import { handleSupabaseError } from '@services/serviceError';

export interface SalarySlipTemplate {
  id?: string;
  name: string;
  header_html: string;
  footer_html: string;
  selected_columns: string[];
  is_default: boolean;
  created_at?: string;
  updated_at?: string;
}

export const salarySlipSettingsKey = (uid: string) => ['salary-slip-template', 'default', uid] as const;

async function updateSelectedColumns(id: string, selectedColumns: string[]): Promise<SalarySlipTemplate> {
  const { data, error } = await supabase
    .from('salary_slip_templates')
    .update({ selected_columns: selectedColumns })
    .eq('id', id)
    .select()
    .single();

  if (error) handleSupabaseError(error, 'salarySlipTemplateService.update');
  return data as unknown as SalarySlipTemplate;
}

export const salarySlipTemplateService = {
  /** Get the default template. */
  async getDefault(): Promise<SalarySlipTemplate | null> {
    const { data, error } = await supabase
      .from('salary_slip_templates')
      .select('*')
      .eq('is_default', true)
      .maybeSingle();

    if (error) handleSupabaseError(error, 'salarySlipTemplateService.getDefault');
    return data as unknown as SalarySlipTemplate | null;
  },

  async saveDefaultColumns(id: string | undefined, selectedColumns: string[]): Promise<SalarySlipTemplate> {
    if (id) return updateSelectedColumns(id, selectedColumns);

    const { data, error } = await supabase
      .from('salary_slip_templates')
      .insert({
        name: 'إعداد كشف الراتب',
        is_default: true,
        header_html: '',
        footer_html: '',
        selected_columns: selectedColumns,
      })
      .select()
      .single();

    if (error?.code === '23505') {
      const current = await salarySlipTemplateService.getDefault();
      if (current?.id) return updateSelectedColumns(current.id, selectedColumns);
    }
    if (error) handleSupabaseError(error, 'salarySlipTemplateService.saveDefaultColumns');
    return data as unknown as SalarySlipTemplate;
  },
};
