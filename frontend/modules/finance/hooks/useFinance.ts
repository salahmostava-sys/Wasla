import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuthQueryGate, authQueryUserId } from '@shared/hooks/useAuthQueryGate';
import { useTemporalContext } from '@app/providers/TemporalContext';
import { financeService, type CreateTransactionInput } from '@services/financeService';
import { useToast } from '@shared/hooks/use-toast';
import { getErrorMessage } from '@services/serviceError';
import { financeQueryKeys } from '../lib/queryKeys';

export function useFinance() {
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const { selectedMonth } = useTemporalContext();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const queryKey = financeQueryKeys.summary(uid, selectedMonth);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey,
    enabled,
    queryFn: () => financeService.getMonthlySummary(selectedMonth),
    staleTime: 5 * 60_000,
  });

  const createMutation = useMutation({
    mutationFn: (input: CreateTransactionInput) => financeService.create(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey }).catch(() => {});
      toast({ title: 'تم إضافة العملية بنجاح' });
    },
    onError: (e) => {
      toast({ title: 'خطأ', description: getErrorMessage(e), variant: 'destructive' });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => financeService.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey }).catch(() => {});
      toast({ title: 'تم الحذف' });
    },
    onError: (e) => {
      toast({ title: 'خطأ في الحذف', description: getErrorMessage(e), variant: 'destructive' });
    },
  });

  const updateMutation = useMutation({
    mutationFn: (params: { id: string; description?: string; amount?: number }) => financeService.update(params.id, params),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey }).catch(() => {});
    },
    onError: (e) => {
      toast({ title: 'خطأ في التعديل', description: getErrorMessage(e), variant: 'destructive' });
    },
  });

  const syncSalaries = useMutation({
    mutationFn: () => financeService.syncSalariesAsExpenses(selectedMonth),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey }).catch(() => {});
      toast({ title: 'تم مزامنة الرواتب' });
    },
    onError: (e) => {
      toast({ title: 'خطأ في المزامنة', description: getErrorMessage(e), variant: 'destructive' });
    },
  });

  const revenue = data?.revenue ?? 0;
  const expenses = data?.expenses ?? 0;
  const balance = data?.balance ?? 0;
  const transactions = data?.transactions ?? [];

  const revenueItems = transactions.filter(t => t.type === 'revenue');
  const expenseItems = transactions.filter(t => t.type === 'expense');

  // Platform performance data for smart recommendations
  const { data: platformStats } = useQuery({
    queryKey: financeQueryKeys.platformStats(uid, selectedMonth),
    enabled,
    staleTime: 5 * 60_000,
    queryFn: () => financeService.getPlatformStats(selectedMonth),
  });

  return {
    loading: isLoading,
    error,
    refetch,
    revenue,
    expenses,
    balance,
    transactions,
    revenueItems,
    expenseItems,
    selectedMonth,
    createTransaction: createMutation.mutateAsync,
    deleteTransaction: deleteMutation.mutateAsync,
    syncSalaries: syncSalaries.mutateAsync,
    isSaving: createMutation.isPending,
    isDeleting: deleteMutation.isPending,
    isSyncing: syncSalaries.isPending,
    updateTransaction: updateMutation.mutateAsync,
    platformStats: platformStats ?? null,
  };
}
