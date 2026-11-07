import { formatCurrency } from '@shared/lib/formatters';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuthQueryGate, authQueryUserId } from '@shared/hooks/useAuthQueryGate';
import { treasuryService } from '@services/treasuryService';
import type { TreasuryTransaction } from '../types/treasury';
import type { TablesInsert } from '@services/supabase/types';
import { useUndo } from '@shared/context/UndoContext';
import { tl, useTl } from '@app/i18n/literals';
import { treasuryQueryKeys } from '../lib/queryKeys';

function describeTreasuryTxType(type: TreasuryTransaction['type']): string {
  if (type === 'income') return tl('إيراد');
  if (type === 'expense') return tl('مصروف');
  return tl('تحويل');
}

/** A query's rows, or an empty list while it is idle or loading. */
function listData<T>(query: { data: T[] | undefined }): T[] {
  return query.data ?? [];
}

export type UseTreasuryOptions = {
  /** Load account balances (a ledger-wide aggregate). Default true. */
  balances?: boolean;
  /** Load the from/to transaction list. Default true (still needs both dates). */
  transactions?: boolean;
};

export function useTreasury(from: string, to: string, options: UseTreasuryOptions = {}) {
  const { balances: loadBalances = true, transactions: loadTransactions = true } = options;
  const tl = useTl();
  const { enabled, userId } = useAuthQueryGate();
  const queryClient = useQueryClient();
  const userKey = authQueryUserId(userId);
  const { registerAction } = useUndo();

  const accountsQuery = useQuery({
    queryKey: treasuryQueryKeys.accounts(userKey),
    queryFn: () => treasuryService.getAccounts(),
    enabled,
  });

  const appsQuery = useQuery({
    queryKey: treasuryQueryKeys.apps(userKey),
    queryFn: () => treasuryService.getApps(),
    enabled,
  });

  const categoriesQuery = useQuery({
    queryKey: treasuryQueryKeys.categories(userKey),
    queryFn: () => treasuryService.getCategories(),
    enabled,
  });

  const balancesQuery = useQuery({
    queryKey: treasuryQueryKeys.balances(userKey),
    queryFn: async () => {
      const accounts = await queryClient.fetchQuery({
        queryKey: treasuryQueryKeys.accounts(userKey),
        queryFn: () => treasuryService.getAccounts(),
        staleTime: 5 * 60_000,
      });
      return treasuryService.getAccountBalances(accounts);
    },
    enabled: enabled && loadBalances,
  });

  const transactionsQuery = useQuery({
    queryKey: treasuryQueryKeys.transactions(userKey, from, to),
    queryFn: () => treasuryService.getTransactions(from, to),
    enabled: enabled && loadTransactions && Boolean(from) && Boolean(to),
  });

  const createTransaction = useMutation({
    mutationFn: (input: TablesInsert<'treasury_transactions'>) => treasuryService.createTransaction(input),
    onSuccess: (newTx) => {
      queryClient.invalidateQueries({ queryKey: treasuryQueryKeys.prefix.transactions });
      queryClient.invalidateQueries({ queryKey: treasuryQueryKeys.prefix.balances });
      registerAction({
        description: tl('إضافة قيد — {{type}} {{value}}', { type: describeTreasuryTxType(newTx.type), value: formatCurrency(Number(newTx.amount)) }),
        undoCommand: async () => {
          await treasuryService.deleteTransaction(newTx.id);
          queryClient.invalidateQueries({ queryKey: treasuryQueryKeys.prefix.transactions });
          queryClient.invalidateQueries({ queryKey: treasuryQueryKeys.prefix.balances });
        },
      });
    },
  });

  const updateTransactionMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<TreasuryTransaction> }) => treasuryService.updateTransaction(id, input),
    onSuccess: (_updatedTx, variables) => {
      queryClient.invalidateQueries({ queryKey: treasuryQueryKeys.prefix.transactions });
      queryClient.invalidateQueries({ queryKey: treasuryQueryKeys.prefix.balances });
      // Snapshot current transactions to find old data
      const currentTxs: TreasuryTransaction[] | undefined = queryClient.getQueryData(treasuryQueryKeys.transactions(userKey, from, to));
      const prevTx = currentTxs?.find(t => t.id === variables.id);
      if (prevTx) {
        registerAction({
          description: tl('تعديل قيد — {{type}} {{value}}', { type: describeTreasuryTxType(prevTx.type), value: formatCurrency(Number(prevTx.amount)) }),
          undoCommand: async () => {
            await treasuryService.updateTransaction(variables.id, {
              type: prevTx.type,
              account_id: prevTx.account_id,
              category_id: prevTx.category_id,
              transfer_to_account_id: prevTx.transfer_to_account_id,
              app_id: prevTx.app_id,
              amount: prevTx.amount,
              description: prevTx.description,
              transaction_date: prevTx.transaction_date,
            });
            queryClient.invalidateQueries({ queryKey: treasuryQueryKeys.prefix.transactions });
            queryClient.invalidateQueries({ queryKey: treasuryQueryKeys.prefix.balances });
          },
        });
      }
    },
  });

  const deleteTransactionMutation = useMutation({
    mutationFn: async (tx: TreasuryTransaction) => {
      // Snapshot the full record BEFORE deleting
      return { deletedTx: tx, _: await treasuryService.deleteTransaction(tx.id) };
    },
    onSuccess: ({ deletedTx }) => {
      queryClient.invalidateQueries({ queryKey: treasuryQueryKeys.prefix.transactions });
      queryClient.invalidateQueries({ queryKey: treasuryQueryKeys.prefix.balances });
      registerAction({
        description: tl('حذف قيد — {{type}} {{value}}', { type: describeTreasuryTxType(deletedTx.type), value: formatCurrency(Number(deletedTx.amount)) }),
        undoCommand: async () => {
          await treasuryService.createTransaction({
            type: deletedTx.type,
            account_id: deletedTx.account_id,
            category_id: deletedTx.category_id,
            transfer_to_account_id: deletedTx.transfer_to_account_id,
            app_id: deletedTx.app_id,
            amount: deletedTx.amount,
            description: deletedTx.description,
            attachment_url: deletedTx.attachment_url,
            transaction_date: deletedTx.transaction_date,
          });
          queryClient.invalidateQueries({ queryKey: treasuryQueryKeys.prefix.transactions });
          queryClient.invalidateQueries({ queryKey: treasuryQueryKeys.prefix.balances });
        },
      });
    },
  });

  const createAccount = useMutation({
    mutationFn: (input: TablesInsert<'treasury_accounts'>) => treasuryService.createAccount(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: treasuryQueryKeys.prefix.accounts });
      queryClient.invalidateQueries({ queryKey: treasuryQueryKeys.prefix.balances });
    },
  });

  const createCategory = useMutation({
    mutationFn: (input: TablesInsert<'treasury_categories'>) => treasuryService.createCategory(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: treasuryQueryKeys.prefix.categories });
    },
  });

  const deleteAccount = useMutation({
    mutationFn: (id: string) => treasuryService.deactivateAccount(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: treasuryQueryKeys.prefix.accounts });
      queryClient.invalidateQueries({ queryKey: treasuryQueryKeys.prefix.balances });
    },
  });

  const deleteCategory = useMutation({
    mutationFn: (id: string) => treasuryService.deactivateCategory(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: treasuryQueryKeys.prefix.categories });
    },
  });

  return {
    accounts: listData(accountsQuery),
    apps: listData(appsQuery),
    categories: listData(categoriesQuery),
    balances: listData(balancesQuery),
    transactions: listData(transactionsQuery),
    isLoading: [accountsQuery, appsQuery, categoriesQuery, transactionsQuery, balancesQuery].some((query) => query.isLoading),
    createTransaction: createTransaction.mutateAsync,
    updateTransaction: updateTransactionMutation.mutateAsync,
    deleteTransaction: deleteTransactionMutation.mutateAsync,
    isDeletingTransaction: deleteTransactionMutation.isPending,
    isUpdatingTransaction: updateTransactionMutation.isPending,
    createAccount: createAccount.mutateAsync,
    createCategory: createCategory.mutateAsync,
    deleteAccount: deleteAccount.mutateAsync,
    deleteCategory: deleteCategory.mutateAsync,
    isCreatingTransaction: createTransaction.isPending,
  };
}
