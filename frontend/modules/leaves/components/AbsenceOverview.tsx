import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { CalendarCheck, Plane } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import type {
  AbsenceRequest,
  FollowUpItem,
  FollowUpKind,
} from '@shared/lib/leaveAbsence';

type Props = Readonly<{
  followUps: FollowUpItem[];
  hintsByRequest: Map<string, string>;
  loading: boolean;
  canRecord: boolean;
  onRecordReturn: (request: AbsenceRequest) => void;
}>;

const KIND_TONE: Record<FollowUpKind, string> = {
  late: 'text-destructive',
  due_today: 'text-warning',
  returning_soon: 'text-muted-foreground',
  departing_soon: 'text-muted-foreground',
};

function followUpLine(item: FollowUpItem, t: TFunction): string {
  switch (item.kind) {
    case 'late':
      return t('leaveLateBy', { count: item.days });
    case 'due_today':
      return t('leaveDueToday');
    case 'returning_soon':
      return t('leaveReturnsIn', { count: item.days });
    default:
      return t('leaveDepartsIn', { count: item.days });
  }
}

/** قائمة «يحتاج متابعتك»: من تأخر أو يعود أو يغادر خلال أسبوع. */
export function AbsenceOverview({
  followUps,
  hintsByRequest,
  loading,
  canRecord,
  onRecordReturn,
}: Props) {
  const { t } = useTranslation();

  return (
    <section aria-labelledby="leave-follow-up-title" className="ds-section flex flex-col gap-2 p-4">
      <h2 id="leave-follow-up-title" className="text-sm font-bold text-foreground">
        {t('leaveFollowUpTitle')}
      </h2>
      {!loading && followUps.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('leaveFollowUpEmpty')}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border/60">
          {followUps.map((item) => {
            const hint = hintsByRequest.get(item.request.id);
            // كل من بدأت إجازته يمكن تسجيل مباشرته — حتى من رجع قبل موعده.
            const recordable = canRecord && item.kind !== 'departing_soon';
            return (
              <li key={item.request.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                    {item.request.employee_name}
                    {item.request.is_travel ? (
                      <Plane size={13} className="text-info" aria-label={t('leaveTravelYes')} />
                    ) : null}
                  </p>
                  <p className={`text-xs ${KIND_TONE[item.kind]}`}>{followUpLine(item, t)}</p>
                  {hint ? (
                    <p className="text-xs text-success">{t('leaveAttendanceHint', { date: hint })}</p>
                  ) : null}
                </div>
                {recordable ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 gap-1.5"
                    onClick={() => onRecordReturn(item.request)}
                  >
                    <CalendarCheck size={14} />
                    {t('leaveRecordReturn')}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
