import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useMemo, useState } from 'react';
import { CalendarCheck, Plane, Undo2 } from 'lucide-react';
import { BaseTable, type TableColumn } from '@shared/components/ui/base-table';
import { Badge } from '@shared/components/ui/badge';
import { Button } from '@shared/components/ui/button';
import { OverflowMenu, type MenuItem } from '@shared/components/ui/overflow-menu';
import {
  absenceState,
  expectedReturnDate,
  matchesRegisterFilter,
  type AbsenceRequest,
  type AbsenceState,
  type RegisterFilter,
} from '@shared/lib/leaveAbsence';

type Props = Readonly<{
  requests: AbsenceRequest[];
  today: string;
  /** leave_type_id → الاسم بلغة الواجهة. */
  leaveTypeNames: Map<string, string>;
  canRecord: boolean;
  onRecordReturn: (request: AbsenceRequest) => void;
  onEditTravel: (request: AbsenceRequest) => void;
  loading?: boolean;
  errorMessage?: string;
  onRetry?: () => void;
}>;

const FILTERS: Array<{ value: RegisterFilter; labelKey: string }> = [
  { value: 'all', labelKey: 'leaveFilterAll' },
  { value: 'on_leave', labelKey: 'leaveFilterOnLeave' },
  { value: 'late', labelKey: 'leaveFilterLate' },
  { value: 'upcoming', labelKey: 'leaveFilterUpcoming' },
  { value: 'ended', labelKey: 'leaveFilterEnded' },
];

const STATE_LABEL: Record<AbsenceState, string> = {
  upcoming: 'leaveStateUpcoming',
  on_leave: 'leaveStateOnLeave',
  due_today: 'leaveStateDueToday',
  late: 'leaveStateLate',
  returned: 'leaveStateReturned',
};

const STATE_STYLE: Record<AbsenceState, string> = {
  upcoming: 'bg-info/15 text-info border-info/30',
  on_leave: 'bg-primary/10 text-primary border-primary/30',
  due_today: 'bg-warning/15 text-warning border-warning/30',
  late: 'bg-destructive/15 text-destructive border-destructive/30',
  returned: 'bg-success/15 text-success border-success/30',
};

type RowActionHandlers = Readonly<{
  t: TFunction;
  today: string;
  canRecord: boolean;
  onRecordReturn: (request: AbsenceRequest) => void;
  onEditTravel: (request: AbsenceRequest) => void;
}>;

/**
 * قائمة إجراءات صف الإجازة المعتمدة. مُصدَّرة لتُلحق بها جلسة الخطابات بندها
 * دون إعادة كتابة السجل.
 */
export function absenceRowActions(request: AbsenceRequest, handlers: RowActionHandlers): MenuItem[] {
  const { t, today, canRecord, onRecordReturn, onEditTravel } = handlers;
  if (!canRecord) return [];
  const items: MenuItem[] = [
    {
      id: 'record-return',
      label: request.returned_on ? t('leaveUndoReturn') : t('leaveRecordReturn'),
      icon: request.returned_on ? <Undo2 size={14} /> : <CalendarCheck size={14} />,
      // المباشرة لا تسبق بداية الإجازة (والخادم يرفضها أيضاً).
      disabled: !request.returned_on && request.start_date > today,
      onClick: () => onRecordReturn(request),
    },
    {
      id: 'travel-details',
      label: t('leaveTravelDetails'),
      icon: <Plane size={14} />,
      onClick: () => onEditTravel(request),
    },
  ];
  // Letters session: add «إقرار مباشرة عمل» here.
  return items;
}

function ActualReturnCell({ row }: Readonly<{ row: AbsenceRequest }>) {
  const { t } = useTranslation();
  if (!row.returned_on) return <span className="text-muted-foreground">—</span>;
  const early = row.returned_on < expectedReturnDate(row.end_date);
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className="font-mono">{row.returned_on}</span>
      {early ? (
        <Badge variant="outline" className="bg-info/15 text-info border-info/30">
          {t('leaveReturnedEarly')}
        </Badge>
      ) : null}
    </span>
  );
}

/** سجل الإجازات المعتمدة: من يغيب، متى يعود، ومن رجع فعلاً. */
export function AbsenceRegister({
  requests,
  today,
  leaveTypeNames,
  canRecord,
  onRecordReturn,
  onEditTravel,
  loading = false,
  errorMessage,
  onRetry,
}: Props) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<RegisterFilter>('all');

  const rows = useMemo(
    () => requests.filter((request) => matchesRegisterFilter(absenceState(request, today), filter)),
    [requests, today, filter],
  );

  const columns: TableColumn<AbsenceRequest>[] = [
    {
      key: 'employee',
      title: t('leaveRepresentative'),
      render: (row) => <span className="font-medium text-foreground">{row.employee_name}</span>,
    },
    {
      key: 'type',
      title: t('leaveType'),
      render: (row) => (row.leave_type_id ? leaveTypeNames.get(row.leave_type_id) : undefined) ?? '—',
    },
    { key: 'start_date', title: t('leaveFrom'), render: (row) => <span className="font-mono">{row.start_date}</span> },
    { key: 'end_date', title: t('leaveTo'), render: (row) => <span className="font-mono">{row.end_date}</span> },
    {
      key: 'expected_return',
      title: t('leaveExpectedReturn'),
      render: (row) => <span className="font-mono">{expectedReturnDate(row.end_date)}</span>,
    },
    { key: 'returned_on', title: t('leaveActualReturn'), render: (row) => <ActualReturnCell row={row} /> },
    {
      key: 'travel',
      title: t('leaveTravel'),
      render: (row) =>
        row.is_travel ? (
          <span className="flex items-center gap-1 text-info">
            <Plane size={13} aria-hidden="true" />
            {t('leaveTravelYes')}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: 'state',
      title: t('leaveStatus'),
      render: (row) => {
        const state = absenceState(row, today);
        return state ? (
          <Badge variant="outline" className={STATE_STYLE[state]}>
            {t(STATE_LABEL[state])}
          </Badge>
        ) : null;
      },
    },
    {
      key: 'actions',
      title: '',
      render: (row) => {
        const items = absenceRowActions(row, {
          t,
          today,
          canRecord,
          onRecordReturn,
          onEditTravel,
        });
        return items.length ? <OverflowMenu items={items} label={t('leaveRowActions')} align="right" /> : null;
      },
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
        <h2 className="text-sm font-bold text-foreground">{t('leaveRegisterTitle')}</h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('leaveRegisterFilterLabel')}>
          {FILTERS.map((option) => {
            const active = filter === option.value;
            return (
              <Button
                key={option.value}
                type="button"
                variant="ghost"
                aria-pressed={active}
                onClick={() => setFilter(option.value)}
                className={`h-8 rounded-lg border px-3 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-field-bg border-field text-muted-foreground hover:bg-accent'
                }`}
              >
                {t(option.labelKey)}
              </Button>
            );
          })}
        </div>
      </div>
      <BaseTable
        ariaLabel={t('leaveRegisterTitle')}
        data={rows}
        columns={columns}
        rowKey={(row) => row.id}
        emptyMessage={t('leaveRegisterEmpty')}
        isLoading={loading}
        errorMessage={errorMessage}
        onRetry={onRetry}
      />
    </div>
  );
}
