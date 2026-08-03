import { supabase } from '@services/supabase/client';
import { handleSupabaseError } from '@services/serviceError';

export interface WalletBalance {
  employee_id: string;
  employee_name: string;
  employee_status: string;
  balance: number;
}

export interface WalletTransaction {
  id: string;
  employee_id: string;
  transaction_type: 'collection' | 'deposit';
  amount: number;
  transaction_date: string;
  notes: string | null;
  created_at: string;
}

const walletService = {
  /**
   * Fetch wallet balances for operationally active employees.
   * Absconding is a sponsorship status, not an employee_status value.
   */
  async getWalletBalances(): Promise<WalletBalance[]> {
    const { data, error } = await supabase
      .from('employee_wallet_balances')
      .select('*')
      .eq('employee_status', 'active');

    if (error) handleSupabaseError(error, 'walletService.getWalletBalances');
    return data as WalletBalance[];
  },

  /**
   * Add a new wallet transaction (collection or deposit)
   */
  async addTransaction(payload: Omit<WalletTransaction, 'id' | 'created_at'>): Promise<WalletTransaction> {
    const { data, error } = await supabase
      .from('employee_wallet_transactions')
      .insert([payload])
      .select()
      .single();

    if (error) handleSupabaseError(error, 'walletService.addTransaction');
    return data as WalletTransaction;
  },

  /**
   * Fetch the history of transactions for a specific employee
   */
  async getEmployeeHistory(employeeId: string): Promise<WalletTransaction[]> {
    const { data, error } = await supabase
      .from('employee_wallet_transactions')
      .select('*')
      .eq('employee_id', employeeId)
      .order('created_at', { ascending: false });

    if (error) handleSupabaseError(error, 'walletService.getEmployeeHistory');
    return data as WalletTransaction[];
  },
  /**
   * Delete a specific wallet transaction
   */
  async deleteTransaction(id: string): Promise<void> {
    const { error } = await supabase
      .from('employee_wallet_transactions')
      .delete()
      .eq('id', id);

    if (error) handleSupabaseError(error, 'walletService.deleteTransaction');
  },

  /**
   * Clear all transactions for an employee
   */
  async clearWallet(employeeId: string): Promise<void> {
    const { error } = await supabase
      .from('employee_wallet_transactions')
      .delete()
      .eq('employee_id', employeeId);

    if (error) handleSupabaseError(error, 'walletService.clearWallet');
  }
};

export default walletService;
