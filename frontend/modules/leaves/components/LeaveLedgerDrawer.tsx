import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { leaveService } from '@services/leaveService';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { leaveQueryKeys } from '@modules/leaves/lib/queryKeys';
import { defaultQueryRetry } from '@shared/lib/query';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@shared/components/ui/sheet';
import { BaseTable, type TableColumn } from '@shared/components/ui/base-table';
import { type LeaveLedgerEntry } from '@modules/leaves/types/leave.types';

type Props = Readonly<{
  employeeId: string | null;
  employeeName: string;
  onClose: () => void;
}>;

/** يعرض الرقم بإشارته صراحةً — «+1.75» تُقرأ فوراً كإضافة، و«1.75» وحدها ملتبسة. */
function formatSignedDays(days: number): string {
  const formatted = Math.abs(days).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  if (days > 0) return `+${formatted}`;
  if (days < 0) return `−${formatted}`;
  return formatted;
}

const buildColumns = (t: TFunction): TableColumn<LeaveLedgerEntry>[] => [
  {
    key: 'entry_date',
    title: t('leaveDate'),
    render: (entry) => <span className="font-mono text-xs">{entry.entry_date}</span>,
  },
  {
    key: 'source',
    title: t('leaveEntryType'),
    render: (entry) => t(`leaveSource${entry.source}`, { defaultValue: entry.source }),
  },
  {
    key: 'days',
    title: t('leaveEntryDays'),
    numeric: true,
    render: (entry) => (
      <span
        className={`font-mono font-semibold ${entry.days < 0 ? 'text-destructive' : 'text-success'}`}
      >
        {formatSignedDays(entry.days)}
      </span>
    ),
  },
  {
    key: 'note',
    title: t('leaveNote'),
    render: (entry) => <span className="text-muted-foreground text-xs">{entry.note ?? '—'}</span>,
  },
];

/**
 * كشف حركات موظف واحد.
 *
 * هذا هو المقابل العملي لاختيار الدفتر بدل عمود رصيد: كل رقم في صفحة الأرصدة
 * يمكن تتبّعه هنا إلى الحركات التي كوّنته، وهو ما يحتاجه المراجع في نزاع عمالي
 * أو عند تصفية المادة 111.
 */
export function LeaveLedgerDrawer({ employeeId, employeeName, onClose }: Props) {
  const { t, i18n } = useTranslation();
  const uid = authQueryUserId(useAuthQueryGate().userId);
  const {
    data: entries = [],
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: leaveQueryKeys.ledger(uid, employeeId ?? ''),
    enabled: Boolean(employeeId),
    queryFn: () => leaveService.getEmployeeLedger(employeeId as string),
    retry: defaultQueryRetry,
  });

  return (
    <Sheet open={Boolean(employeeId)} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent className="sm:max-w-lg" dir={i18n.dir()}>
        <SheetHeader>
          <SheetTitle>{t('leaveLedgerTitle')}</SheetTitle>
          <SheetDescription>{employeeName}</SheetDescription>
        </SheetHeader>

        <div className="mt-4">
          <BaseTable
            ariaLabel={t('leaveLedgerAria', { name: employeeName })}
            data={entries}
            columns={buildColumns(t)}
            isLoading={isLoading}
            errorMessage={error ? t('leaveLedgerError') : undefined}
            onRetry={() => { refetch().catch(() => {}); }}
            emptyMessage={t('leaveLedgerEmpty')}
            rowKey={(entry) => entry.id}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
