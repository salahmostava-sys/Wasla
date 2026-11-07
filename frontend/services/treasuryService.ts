import { supabase } from '@services/supabase/client';
import { fetchAllPages } from '@shared/lib/supabaseUtils';
import { handleSupabaseError } from '@services/serviceError';
import { isMissingRpcError } from '@services/missingRpc';
import type { TreasuryAccount, TreasuryCategory, TreasuryTransaction, TreasuryAccountBalance } from '@services/types/treasury';
import type { Tables, TablesInsert, TablesUpdate } from '@services/supabase/types';

export const treasuryService = {
  // Accounts
  getAccounts: async () => {
    const { data, error } = await supabase
      .from('treasury_accounts')
      .select('*')
      .eq('is_active', true)
      .order('name');
    if (error) handleSupabaseError(error, 'treasuryService.getAccounts');
    return (data ?? []) as TreasuryAccount[];
  },

  getApps: async () => {
    const { data, error } = await supabase
      .from('apps')
      .select('id, name')
      .eq('is_active', true)
      .order('name');
    if (error) handleSupabaseError(error, 'treasuryService.getApps');
    return data as { id: string; name: string }[];
  },

  createAccount: async (input: TablesInsert<'treasury_accounts'>) => {
    const { data, error } = await supabase
      .from('treasury_accounts')
      .insert(input)
      .select()
      .single();
    if (error) handleSupabaseError(error, 'treasuryService.createAccount');
    return data as TreasuryAccount;
  },

  updateAccount: async (id: string, input: TablesUpdate<'treasury_accounts'>) => {
    const { error } = await supabase
      .from('treasury_accounts')
      .update(input)
      .eq('id', id);
    if (error) handleSupabaseError(error, 'treasuryService.updateAccount');
  },

  deactivateAccount: async (id: string) => {
    const { error } = await supabase
      .from('treasury_accounts')
      .update({ is_active: false })
      .eq('id', id);
    if (error) handleSupabaseError(error, 'treasuryService.deactivateAccount');
  },

  // Categories
  getCategories: async () => {
    const { data, error } = await supabase
      .from('treasury_categories')
      .select('*')
      .eq('is_active', true)
      .order('name');
    if (error) handleSupabaseError(error, 'treasuryService.getCategories');
    return data as TreasuryCategory[];
  },

  createCategory: async (input: TablesInsert<'treasury_categories'>) => {
    const { data, error } = await supabase
      .from('treasury_categories')
      .insert(input)
      .select()
      .single();
    if (error) handleSupabaseError(error, 'treasuryService.createCategory');
    return data as TreasuryCategory;
  },

  deactivateCategory: async (id: string) => {
    const { error } = await supabase
      .from('treasury_categories')
      .update({ is_active: false })
      .eq('id', id);
    if (error) handleSupabaseError(error, 'treasuryService.deactivateCategory');
  },

  // Transactions
  getTransactions: async (from: string, to: string) => {
    // FIX: paginate to bypass Supabase's default 1000-row limit.
    // Companies with 1000+ transactions in the selected range were
    // silently missing rows beyond row 1000.
    const PAGE_SIZE = 1000;
    const allRows: TreasuryTransaction[] = [];
    let offset = 0;
    let hasMore = true;
    while (hasMore) {
      const { data, error } = await supabase
        .from('treasury_transactions')
        .select(`
          *,
          account:treasury_accounts!account_id(name),
          transfer_to_account:treasury_accounts!transfer_to_account_id(name),
          category:treasury_categories!category_id(name),
          app:apps!app_id(name)
        `)
        .gte('transaction_date', from)
        .lte('transaction_date', to)
        .order('transaction_date', { ascending: false })
        .order('created_at', { ascending: false })
        // Rows can tie on both transaction_date and created_at (e.g. a bulk
        // import inserted in one DB transaction, where created_at is constant).
        // Without a unique final key, Postgres has no stable order for those
        // ties across two separate .range() queries, so a page boundary can
        // duplicate one tied row and drop another.
        .order('id', { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1);
      if (error) handleSupabaseError(error, 'treasuryService.getTransactions');
      const rows = (data ?? []) as TreasuryTransaction[];
      allRows.push(...rows);
      hasMore = rows.length === PAGE_SIZE;
      offset += PAGE_SIZE;
    }
    return allRows;
  },

  createTransaction: async (input: TablesInsert<'treasury_transactions'>) => {
    const { data, error } = await supabase
      .from('treasury_transactions')
      .insert(input)
      .select()
      .single();
    if (error) handleSupabaseError(error, 'treasuryService.createTransaction');
    return data as TreasuryTransaction;
  },

  updateTransaction: async (id: string, input: TablesUpdate<'treasury_transactions'>) => {
    const { data, error } = await supabase
      .from('treasury_transactions')
      .update(input)
      .eq('id', id)
      .select()
      .single();
    if (error) handleSupabaseError(error, 'treasuryService.updateTransaction');
    return data as TreasuryTransaction;
  },

  deleteTransaction: async (id: string) => {
    const { error } = await supabase
      .from('treasury_transactions')
      .delete()
      .eq('id', id);
    if (error) handleSupabaseError(error, 'treasuryService.deleteTransaction');
  },

  // Balances: per-account ledger totals, summed in the database when the RPC exists
  // (20261106100200), otherwise from one paged ledger including both sides of each transfer.
  getAccountBalances: async (cachedAccounts?: TreasuryAccount[]): Promise<TreasuryAccountBalance[]> => {
    const accounts = cachedAccounts ?? await treasuryService.getAccounts();
    if (!accounts.length) return [];
    const totals = new Map(accounts.map((account) => [account.id, { income: 0, expense: 0 }]));
    const rpcTotals = await fetchAccountTotalsViaRpc();
    if (rpcTotals) {
      for (const row of rpcTotals) {
        const target = totals.get(row.account_id);
        if (!target) continue;
        target.income = Number(row.total_in);
        target.expense = Number(row.total_out);
      }
    } else {
      await sumLedgerInBrowser(totals);
    }
    return accounts.map((account) => {
      const accountTotals = totals.get(account.id);
      if (!accountTotals) throw new Error('Missing initialized treasury account totals');
      const { income, expense } = accountTotals;
      return {
        ...account,
        total_in: income,
        total_out: expense,
        current_balance: Number(account.initial_balance) + income - expense,
      };
    });
  },
};

type AccountTotals = Map<string, { income: number; expense: number }>;

/** Null when the RPC is not deployed yet; any other error is thrown. */
async function fetchAccountTotalsViaRpc() {
  const { data, error } = await supabase.rpc('get_treasury_account_totals');
  if (error) {
    if (isMissingRpcError(error)) return null;
    handleSupabaseError(error, 'treasuryService.getAccountBalances.rpc');
  }
  return data ?? [];
}

/** Fallback: page the whole ledger and apply the same arithmetic as the RPC. */
async function sumLedgerInBrowser(totals: AccountTotals) {
  const rows = await fetchAllPages<Pick<Tables<'treasury_transactions'>, 'type' | 'account_id' | 'transfer_to_account_id' | 'amount'>>(
    async (offset, limit, order) => {
      const page = await supabase
        .from('treasury_transactions')
        .select('type, account_id, transfer_to_account_id, amount')
        .order(order.column, { ascending: order.ascending })
        .range(offset, offset + limit - 1);
      if (page.error) handleSupabaseError(page.error, 'treasuryService.getAccountBalances');
      return page;
    },
  );
  for (const row of rows) {
    const amount = Number(row.amount);
    const source = totals.get(row.account_id);
    if (source && row.type === 'income') {
      source.income += amount;
    }
    if (source && (row.type === 'expense' || row.type === 'transfer')) {
      source.expense += amount;
    }
    if (row.type !== 'transfer') continue;
    const destination = totals.get(row.transfer_to_account_id ?? '');
    if (destination) destination.income += amount;
  }
}
