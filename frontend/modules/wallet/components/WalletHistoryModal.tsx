import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { Loader2, ArrowUpRight, ArrowDownRight, Trash2, Eraser } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@shared/components/ui/alert-dialog';
import { Button } from '@shared/components/ui/button';
import { useToast } from '@shared/hooks/use-toast';
import walletService from '@services/walletService';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { walletQueryKeys } from '@shared/lib/queryKeys/wallet';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useLanguage } from '@app/providers/LanguageContext';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: { id: string; name: string };
}

interface WalletHistoryTx {
  id: string;
  transaction_type: string;
  transaction_date: string;
  notes?: string | null;
  amount: number;
}

type DeleteAction = { employeeId: string } & (
  | { kind: 'transaction'; transactionId: string }
  | { kind: 'wallet' }
);

function renderHistoryContent(
  isLoading: boolean,
  history: WalletHistoryTx[],
  onDelete: (id: string) => void,
  t: TFunction,
  locale: typeof ar,
  pending: boolean,
) {
  if (isLoading) {
    return (
      <div className="flex justify-center p-8">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (history.length === 0) {
    return (
      <div className="text-center p-8 text-muted-foreground text-sm">
        {t('walletNoTransactions')}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {history.map((tx) => {
        const appearance = walletTransactionAppearance(tx.transaction_type === 'collection');
        function renderWalletTransactionDate() {
          return (
            <div className="text-xs text-muted-foreground flex gap-2">
              <span>{format(new Date(tx.transaction_date), 'dd MMMM yyyy', { locale })}</span>
              {tx.notes && <span>• {tx.notes}</span>}
            </div>
          );
        }

        return (
          <div
            key={tx.id}
            className="flex items-center justify-between p-3 rounded-lg border border-border bg-card group"
          >
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-full ${appearance.iconColor}`}>
                <appearance.Icon size={16} />
              </div>
              <div>
                <div className="font-medium text-sm">{t(appearance.label)}</div>
                {renderWalletTransactionDate()}
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className={`font-bold ${appearance.amountColor}`} dir="ltr">
                {appearance.sign}
                {tx.amount}
              </div>
              <Button
                variant="ghost"
                type="button"
                onClick={() => onDelete(tx.id)}
                disabled={pending}
                className="text-muted-foreground hover:text-destructive sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 transition-opacity"
                title={t('walletDeleteTransaction')}
                aria-label={t('walletDeleteTransaction')}
              >
                <Trash2 size={16} />
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

const WalletHistoryModal = ({ open, onOpenChange, employee }: Props) => {
  const { t } = useTranslation();
  const { lang, isRTL } = useLanguage();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [confirmation, setConfirmation] = React.useState<DeleteAction | null>(null);
  // Lock immediately; the mutation's pending state arrives on the next render.
  const deleting = React.useRef(false);

  const { data: history = [], isLoading } = useQuery({
    queryKey: walletQueryKeys.history(uid, employee.id),
    enabled: enabled && open,
    queryFn: () => walletService.getEmployeeHistory(employee.id),
  });

  const deletion = useMutation({
    mutationFn: (action: DeleteAction) =>
      action.kind === 'wallet'
        ? walletService.clearWallet(action.employeeId)
        : walletService.deleteTransaction(action.transactionId),
    onSuccess: (_, action) => {
      queryClient.invalidateQueries({ queryKey: walletQueryKeys.history(uid, action.employeeId) });
      queryClient.invalidateQueries({ queryKey: walletQueryKeys.balances(uid) });
      toast({ title: t(action.kind === 'wallet' ? 'walletCleared' : 'walletTransactionDeleted') });
      setConfirmation(null);
    },
    onError: (err, action) => {
      toast({
        title: t(action.kind === 'wallet' ? 'walletClearError' : 'walletTransactionDeleteError'),
        description: err.message,
        variant: 'destructive',
      });
    },
    onSettled: () => {
      deleting.current = false;
    },
  });

  const confirmDeletion = () => {
    if (!confirmation || deleting.current) return;
    deleting.current = true;
    deletion.mutate(confirmation);
  };

  function renderWalletHistoryHeader() {
    return (
      <DialogHeader className="flex flex-row items-center justify-between mt-2">
        <DialogTitle className="text-start">
          {t('walletHistoryTitle', { name: employee.name })}
        </DialogTitle>
        {history.length > 0 && (
          <Button
            variant="destructive"
            size="sm"
            className="h-8 gap-1 ms-6 relative z-10"
            disabled={deletion.isPending}
            onClick={() => setConfirmation({ kind: 'wallet', employeeId: employee.id })}
          >
            <Eraser size={14} /> {t('walletClearAll')}
          </Button>
        )}
      </DialogHeader>
    );
  }

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (deleting.current) return;
          if (!next) setConfirmation(null);
          onOpenChange(next);
        }}
      >
        <DialogContent className="sm:max-w-[500px]" dir={isRTL ? 'rtl' : 'ltr'}>
          {renderWalletHistoryHeader()}
          <div className="py-2 max-h-[60vh] overflow-y-auto custom-sidebar-scroll">
            {renderHistoryContent(
              isLoading,
              history,
              (id) => {
                setConfirmation({
                  kind: 'transaction',
                  transactionId: id,
                  employeeId: employee.id,
                });
              },
              t,
              lang === 'ar' ? ar : enUS,
              deletion.isPending,
            )}
          </div>
        </DialogContent>
      </Dialog>
      <WalletDeletionConfirmation
        open={open}
        action={confirmation}
        pending={deletion.isPending}
        isDeleting={() => deleting.current}
        isRTL={isRTL}
        employeeName={employee.name}
        onCancel={() => setConfirmation(null)}
        onConfirm={confirmDeletion}
      />
    </>
  );
};

export default WalletHistoryModal;

function WalletDeletionConfirmation({
  open,
  action,
  pending,
  isDeleting,
  isRTL,
  employeeName,
  onCancel,
  onConfirm,
}: Readonly<{
  open: boolean;
  action: DeleteAction | null;
  pending: boolean;
  isDeleting: () => boolean;
  isRTL: boolean;
  employeeName: string;
  onCancel: () => void;
  onConfirm: () => void;
}>) {
  const { t } = useTranslation();
  const copy = walletDeletionCopy(action?.kind);
  return (
    <AlertDialog
      open={open && action !== null}
      onOpenChange={(next) => {
        if (!next && !isDeleting()) onCancel();
      }}
    >
      <AlertDialogContent dir={isRTL ? 'rtl' : 'ltr'} role="alertdialog">
        <AlertDialogHeader>
          <AlertDialogTitle>{t(copy.title)}</AlertDialogTitle>
          <AlertDialogDescription>
            {t(copy.description, { name: employeeName })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2 sm:justify-start">
          <AlertDialogCancel disabled={pending}>{t('cancel')}</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
            disabled={pending}
            onClick={(e) => {
              e.preventDefault();
              onConfirm();
            }}
          >
            {pending ? t('walletClearing') : t(copy.action)}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function walletDeletionCopy(kind: DeleteAction['kind'] | undefined) {
  if (kind === 'wallet')
    return {
      title: 'walletClearConfirmTitle',
      description: 'walletClearConfirmDescription',
      action: 'walletClearConfirmAction',
    };
  return {
    title: 'walletDeleteConfirm',
    description: 'walletDeleteConfirmDescription',
    action: 'walletDeleteTransaction',
  };
}

function walletTransactionAppearance(isCollection: boolean) {
  if (isCollection)
    return {
      Icon: ArrowUpRight,
      iconColor: 'bg-orange-100 text-orange-600 dark:bg-orange-900/30',
      amountColor: 'text-orange-600',
      label: 'walletCashCollection',
      sign: '+',
    };
  return {
    Icon: ArrowDownRight,
    iconColor: 'bg-green-100 text-green-600 dark:bg-green-900/30',
    amountColor: 'text-green-600',
    label: 'walletDepositPaid',
    sign: '-',
  };
}
