import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, X, Plane } from 'lucide-react';
import { BaseTable, type TableColumn } from '@shared/components/ui/base-table';
import { Button } from '@shared/components/ui/button';
import { Badge } from '@shared/components/ui/badge';
import { toast } from '@shared/components/ui/sonner';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import { defaultQueryRetry } from '@shared/lib/query';
import { leaveService } from '@services/leaveService';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { leaveQueryKeys } from '@modules/leaves/lib/queryKeys';
import {
  type FlightTicketRequestStatus,
  type LeaveRequestRow,
  type LeaveRequestStatus,
} from '@modules/leaves/types/leave.types';

type Props = Readonly<{
  canApprove: boolean;
  canEdit: boolean;
  onChanged: () => void;
  /** بعد اعتماد ناجح — الصفحة تسأل عن المباشرة إن كانت الإجازة قد انتهت. */
  onApproved?: (row: LeaveRequestRow) => void;
}>;

const STATUS_VARIANT: Record<LeaveRequestStatus, string> = {
  pending: 'bg-warning/15 text-warning border-warning/30',
  approved: 'bg-success/15 text-success border-success/30',
  rejected: 'bg-destructive/15 text-destructive border-destructive/30',
  cancelled: 'bg-muted text-muted-foreground border-border',
};

const TICKET_STATUS_STYLE: Record<FlightTicketRequestStatus, string> = {
  none: 'bg-muted text-muted-foreground border-border',
  requested: 'bg-warning/15 text-foreground border-warning/30',
  issued: 'bg-info/15 text-info border-info/30',
  rejected: 'bg-destructive/15 text-destructive border-destructive/30',
  cancelled: 'bg-muted text-muted-foreground border-border',
};

export function LeaveRequestsTable({ canApprove, canEdit, onChanged, onApproved }: Props) {
  const { t, i18n } = useTranslation();
  const [actingOn, setActingOn] = useState<string | null>(null);
  const uid = authQueryUserId(useAuthQueryGate().userId);

  const {
    data: requests = [],
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: leaveQueryKeys.requests(uid),
    queryFn: () => leaveService.getRequests(),
    retry: defaultQueryRetry,
    staleTime: 5 * 60_000,
  });

  const runAction = async (
    id: string,
    action: () => Promise<void>,
    successMessage: string,
    afterSuccess?: () => void,
  ) => {
    setActingOn(id);
    try {
      await action();
      toast.success(successMessage);
      await refetch();
      onChanged();
      afterSuccess?.();
    } catch (err) {
      logError('[Leaves] request action failed', err);
      toast.error(t('leaveActionFailed'), { description: getErrorMessage(err), duration: 8000 });
    } finally {
      setActingOn(null);
    }
  };

  const columns: TableColumn<LeaveRequestRow>[] = [
    {
      key: 'employee',
      title: t('leaveRepresentative'),
      render: (row) => (
        <span className="font-semibold whitespace-nowrap">{row.employees?.name ?? '—'}</span>
      ),
    },
    {
      key: 'period',
      title: t('leavePeriod'),
      render: (row) => (
        <span className="font-mono text-xs whitespace-nowrap">
          <bdi>{row.start_date}</bdi> {i18n.dir() === 'rtl' ? '←' : '→'} <bdi>{row.end_date}</bdi>
        </span>
      ),
    },
    {
      key: 'calendar_days',
      title: t('leaveDays'),
      numeric: true,
      render: (row) => <span className="font-mono">{row.calendar_days}</span>,
    },
    {
      key: 'deducted_days',
      title: t('leaveDeducted'),
      numeric: true,
      render: (row) => (
        <span className="font-mono font-semibold text-primary">{row.deducted_days}</span>
      ),
    },
    {
      key: 'status',
      title: t('leaveStatus'),
      render: (row) => (
        <Badge variant="outline" className={STATUS_VARIANT[row.status]}>
          {t(`leaveStatus${row.status}`)}
        </Badge>
      ),
    },
    {
      key: 'flight_ticket',
      title: t('leaveFlightTicket'),
      render: (row) => <LeaveFlightTicketCell row={row} />,
    },
    {
      key: 'actions',
      title: t('leaveAction'),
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
                    className="h-11 sm:h-8 gap-1 text-xs text-success"
                    onClick={() =>
                      runAction(
                        row.id,
                        () => leaveService.approveRequest(row.id),
                        t('leaveRequestApproved'),
                        () => onApproved?.({ ...row, status: 'approved' }),
                      )
                    }
                  >
                    <Check size={14} /> {t('leaveApprove')}{' '}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    className="h-11 sm:h-8 gap-1 text-xs text-destructive"
                    onClick={() =>
                      runAction(
                        row.id,
                        () => leaveService.rejectRequest(row.id),
                        t('leaveRequestRejected'),
                      )
                    }
                  >
                    <X size={14} /> {t('leaveReject')}{' '}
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
                  className="h-11 sm:h-8 gap-1 text-xs text-info border-info/30 hover:bg-info/10"
                  onClick={() =>
                    runAction(
                      row.id,
                      () => leaveService.updateFlightTicketStatus(row.id, 'issued'),
                      t('leaveTicketRecorded'),
                    )
                  }
                >
                  <Plane size={14} /> {t('leaveIssueTicket')}{' '}
                </Button>
              )}
              {canEdit && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  className="h-11 sm:h-8 gap-1 text-xs"
                  onClick={() =>
                    runAction(
                      row.id,
                      () => leaveService.cancelRequest(row.id),
                      t('leaveRequestCancelled'),
                    )
                  }
                >
                  <X size={14} /> {t('leaveCancel')}{' '}
                </Button>
              )}
              {!canIssueTicket && !canEdit && (
                <span className="text-xs text-muted-foreground">—</span>
              )}
            </div>
          );
        }
        return <span className="text-xs text-muted-foreground">—</span>;
      },
    },
  ];

  return (
    <BaseTable
      ariaLabel={t('leaveRequestsTitle')}
      data={requests}
      columns={columns}
      isLoading={isLoading}
      errorMessage={error ? t('leaveRequestsError') : undefined}
      onRetry={() => {
        refetch().catch((error) => logError('[Data] refresh failed', error));
      }}
      emptyMessage={t('leaveRequestsEmpty')}
      rowKey={(row) => row.id}
    />
  );
}

function hasNoFlightTicket(row: LeaveRequestRow): boolean {
  return (
    !row.includes_flight_ticket &&
    (!row.flight_ticket_status || row.flight_ticket_status === 'none')
  );
}

function LeaveFlightTicketCell({ row }: Readonly<{ row: LeaveRequestRow }>) {
  const { t } = useTranslation();

  if (hasNoFlightTicket(row)) {
    return <span className="text-xs text-muted-foreground/60">—</span>;
  }

  const status = row.flight_ticket_status ?? 'requested';
  const label = t(`leaveTicketStatus${status}`, { defaultValue: t('leaveTicketRequested') });
  const style = TICKET_STATUS_STYLE[status] ?? TICKET_STATUS_STYLE.requested;

  return (
    <div className="flex flex-col gap-0.5">
      <span
        className={`inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-lg border font-mono ${style}`}
      >
        <Plane size={12} className="shrink-0" />
        {label}
      </span>
      <LeaveTicketIssuedDate status={status} issuedAt={row.flight_ticket_issued_at} />
      {row.flight_ticket_notes && (
        <span
          className="text-xs text-muted-foreground/80 truncate max-w-[140px]"
          title={row.flight_ticket_notes}
        >
          {row.flight_ticket_notes}
        </span>
      )}
    </div>
  );
}

function LeaveTicketIssuedDate({
  status,
  issuedAt,
}: Readonly<{ status: string; issuedAt: string | null | undefined }>) {
  const { t } = useTranslation();
  if (status !== 'issued' || !issuedAt) return null;
  return (
    <span className="text-xs text-muted-foreground font-mono">
      {t('leaveTicketIssuedDate')} {issuedAt.slice(0, 10)}
    </span>
  );
}
