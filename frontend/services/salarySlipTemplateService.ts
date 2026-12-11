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

export const salarySlipTemplateService = {
  /** Get all templates. */
  async getAll(): Promise<SalarySlipTemplate[]> {
    const { data, error } = await supabase
      .from('salary_slip_templates')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) handleSupabaseError(error, 'salarySlipTemplateService.getAll');
    return (data || []) as unknown as SalarySlipTemplate[];
  },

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
    if (id) return salarySlipTemplateService.update(id, { selected_columns: selectedColumns });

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
      if (current?.id) return salarySlipTemplateService.update(current.id, { selected_columns: selectedColumns });
    }
    if (error) handleSupabaseError(error, 'salarySlipTemplateService.saveDefaultColumns');
    return data as unknown as SalarySlipTemplate;
  },

  /** Create a new template. */
  async create(template: Omit<SalarySlipTemplate, 'id' | 'created_at' | 'updated_at'>): Promise<SalarySlipTemplate> {
    // If setting as default, unset others first. Checking the error matters here:
    // if this silently fails, the insert below still runs and two rows end up with
    // is_default = true, and every later getDefault() call then throws PGRST116
    // ("more than one row returned") instead of finding a default at all.
    if (template.is_default) {
      const { error: clearError } = await supabase
        .from('salary_slip_templates')
        .update({ is_default: false })
        .eq('is_default', true);
      if (clearError) handleSupabaseError(clearError, 'salarySlipTemplateService.create.clearDefault');
    }

    const { data, error } = await supabase
      .from('salary_slip_templates')
      .insert(template)
      .select()
      .single();

    if (error) handleSupabaseError(error, 'salarySlipTemplateService.create');
    return data as unknown as SalarySlipTemplate;
  },

  /** Update an existing template. */
  async update(id: string, updates: Partial<SalarySlipTemplate>): Promise<SalarySlipTemplate> {
    if (updates.is_default) {
      const { error: clearError } = await supabase
        .from('salary_slip_templates')
        .update({ is_default: false })
        .eq('is_default', true);
      if (clearError) handleSupabaseError(clearError, 'salarySlipTemplateService.update.clearDefault');
    }

    const { data, error } = await supabase
      .from('salary_slip_templates')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) handleSupabaseError(error, 'salarySlipTemplateService.update');
    return data as unknown as SalarySlipTemplate;
  },

  /** Delete a template. */
  async delete(id: string): Promise<void> {
    const { error } = await supabase
      .from('salary_slip_templates')
      .delete()
      .eq('id', id);

    if (error) handleSupabaseError(error, 'salarySlipTemplateService.delete');
  },

  /** Set a template as default. */
  async setDefault(id: string): Promise<void> {
    // Transaction-like behavior — checked, for the same reason as create()/update():
    // an unchecked failure here would leave the old default in place while still
    // promoting `id`, so two rows would carry is_default = true.
    const { error: clearError } = await supabase
      .from('salary_slip_templates')
      .update({ is_default: false })
      .neq('id', id);
    if (clearError) handleSupabaseError(clearError, 'salarySlipTemplateService.setDefault.clearOthers');

    const { error } = await supabase
      .from('salary_slip_templates')
      .update({ is_default: true })
      .eq('id', id);

    if (error) handleSupabaseError(error, 'salarySlipTemplateService.setDefault');
  }
};
