import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, X, Ban } from 'lucide-react';
import { BaseTable, type TableColumn } from '@shared/components/ui/base-table';
import { Button } from '@shared/components/ui/button';
import { Badge } from '@shared/components/ui/badge';
import { toast } from '@shared/components/ui/sonner';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import { defaultQueryRetry } from '@shared/lib/query';
import { leaveService } from '@services/leaveService';
import {
  LEAVE_STATUS_LABEL,
  type LeaveRequestRow,
  type LeaveRequestStatus,
} from '@modules/leaves/types/leave.types';

type Props = Readonly<{
  canApprove: boolean;
  canEdit: boolean;
  onChanged: () => void;
}>;

const STATUS_VARIANT: Record<LeaveRequestStatus, string> = {
  pending: 'bg-warning/15 text-warning border-warning/30',
  approved: 'bg-success/15 text-success border-success/30',
  rejected: 'bg-destructive/15 text-destructive border-destructive/30',
  cancelled: 'bg-muted text-muted-foreground border-border',
};

export function LeaveRequestsTable({ canApprove, canEdit, onChanged }: Props) {
  const [actingOn, setActingOn] = useState<string | null>(null);

  const {
    data: requests = [],
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['leaves', 'requests'],
    queryFn: () => leaveService.getRequests(),
    retry: defaultQueryRetry,
    staleTime: 5 * 60_000,
  });

  const runAction = async (
    id: string,
    action: () => Promise<void>,
    successMessage: string,
  ) => {
    setActingOn(id);
    try {
      await action();
      toast.success(successMessage);
      await refetch();
      // الاعتماد يقيّد خصماً في الدفتر، فالأرصدة المعروضة في التبويب الآخر
      // تصير قديمة فوراً ما لم تُحدَّث معه.
      onChanged();
    } catch (err) {
      logError('[Leaves] request action failed', err);
      toast.error('تعذر تنفيذ الإجراء', { description: getErrorMessage(err), duration: 8000 });
    } finally {
      setActingOn(null);
    }
  };

  const columns: TableColumn<LeaveRequestRow>[] = [
    {
      key: 'employee',
      title: 'المندوب',
      render: (row) => (
        <span className="font-semibold whitespace-nowrap">{row.employees?.name ?? '—'}</span>
      ),
    },
    {
      key: 'period',
      title: 'الفترة',
      render: (row) => (
        <span className="font-mono text-xs whitespace-nowrap">
          {row.start_date} ← {row.end_date}
        </span>
      ),
    },
    {
      key: 'calendar_days',
      title: 'أيام',
      numeric: true,
      render: (row) => <span className="font-mono">{row.calendar_days}</span>,
    },
    {
      key: 'deducted_days',
      title: 'يُخصم',
      numeric: true,
      render: (row) => (
        <span className="font-mono font-semibold text-primary">{row.deducted_days}</span>
      ),
    },
    {
      key: 'status',
      title: 'الحالة',
      render: (row) => (
        <Badge variant="outline" className={STATUS_VARIANT[row.status]}>
          {LEAVE_STATUS_LABEL[row.status]}
        </Badge>
      ),
    },
    {
      key: 'actions',
      title: 'إجراء',
      render: (row) => {
        const busy = actingOn === row.id;
        if (row.status === 'pending') {
          return (
            <div className="flex items-center gap-1.5">
              {canApprove && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    className="h-8 gap-1 text-xs text-success"
                    onClick={() => runAction(row.id, () => leaveService.approveRequest(row.id), 'تم اعتماد الطلب')}
                  >
                    <Check size={14} /> اعتماد
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    className="h-8 gap-1 text-xs text-destructive"
                    onClick={() => runAction(row.id, () => leaveService.rejectRequest(row.id), 'تم رفض الطلب')}
                  >
                    <X size={14} /> رفض
                  </Button>
                </>
              )}
              {!canApprove && <span className="text-xs text-muted-foreground">—</span>}
            </div>
          );
        }
        if (row.status === 'approved' && canEdit) {
          return (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              className="h-8 gap-1 text-xs"
              onClick={() => runAction(row.id, () => leaveService.cancelRequest(row.id), 'تم إلغاء الإجازة وإعادة الرصيد')}
            >
              <Ban size={14} /> إلغاء
            </Button>
          );
        }
        return <span className="text-xs text-muted-foreground">—</span>;
      },
    },
  ];

  return (
    <BaseTable
      ariaLabel="طلبات الإجازات"
      data={requests}
      columns={columns}
      isLoading={isLoading}
      errorMessage={error ? 'تعذر تحميل طلبات الإجازات' : undefined}
      onRetry={() => { refetch().catch(() => {}); }}
      emptyMessage="لا توجد طلبات إجازة"
      rowKey={(row) => row.id}
    />
  );
}
