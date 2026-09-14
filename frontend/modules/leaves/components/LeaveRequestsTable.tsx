import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, X, Ban, Plane } from 'lucide-react';
import { BaseTable, type TableColumn } from '@shared/components/ui/base-table';
import { Button } from '@shared/components/ui/button';
import { Badge } from '@shared/components/ui/badge';
import { toast } from '@shared/components/ui/sonner';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import { defaultQueryRetry } from '@shared/lib/query';
import { leaveService } from '@services/leaveService';
import {
  FLIGHT_TICKET_STATUS_LABEL,
  LEAVE_STATUS_LABEL,
  type FlightTicketRequestStatus,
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

const TICKET_STATUS_STYLE: Record<FlightTicketRequestStatus, string> = {
  none: 'bg-muted text-muted-foreground border-border',
  requested: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30',
  issued: 'bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30',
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
      key: 'flight_ticket',
      title: 'تذكرة السفر',
      render: (row) => {
        if (!row.includes_flight_ticket && (!row.flight_ticket_status || row.flight_ticket_status === 'none')) {
          return <span className="text-xs text-muted-foreground/60">—</span>;
        }

        const status = row.flight_ticket_status ?? 'requested';
        const label = FLIGHT_TICKET_STATUS_LABEL[status] ?? 'تذكرة مطلوبة';
        const style = TICKET_STATUS_STYLE[status] ?? TICKET_STATUS_STYLE.requested;

        return (
          <div className="flex flex-col gap-0.5">
            <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-lg border font-mono ${style}`}>
              <Plane size={12} className="shrink-0" />
              {label}
            </span>
            {status === 'issued' && row.flight_ticket_issued_at && (
              <span className="text-[10px] text-muted-foreground font-mono">
                صُرفت: {row.flight_ticket_issued_at.slice(0, 10)}
              </span>
            )}
            {row.flight_ticket_notes && (
              <span className="text-[10px] text-muted-foreground/80 truncate max-w-[140px]" title={row.flight_ticket_notes}>
                {row.flight_ticket_notes}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'actions',
      title: 'إجراء',
      render: (row) => {
        const busy = actingOn === row.id;
        const canIssueTicket =
          (canApprove || canEdit) &&
          row.status === 'approved' &&
          row.includes_flight_ticket &&
          row.flight_ticket_status === 'requested';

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
        if (row.status === 'approved') {
          return (
            <div className="flex items-center gap-1.5">
              {canIssueTicket && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  className="h-8 gap-1 text-xs text-sky-600 dark:text-sky-400 border-sky-500/30 hover:bg-sky-500/10"
                  onClick={() => runAction(
                    row.id,
                    () => leaveService.updateFlightTicketStatus(row.id, 'issued'),
                    'تم تسجيل صرف تذكرة السفر بنجاح'
                  )}
                >
                  <Plane size={14} /> صرف التذكرة
                </Button>
              )}
              {canEdit && (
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
              )}
              {!canIssueTicket && !canEdit && <span className="text-xs text-muted-foreground">—</span>}
            </div>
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
