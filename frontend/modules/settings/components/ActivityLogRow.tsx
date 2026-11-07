import { Fragment } from 'react';
import { format } from 'date-fns';
import { ChevronDown, ChevronUp, Eye, User, Settings } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import {
  type AuditLog,
  type ReferenceLabels,
  actionLabels,
  tableLabels,
  auditRecordLabel,
  avatarChar,
  displayName,
  buildChangeSummary,
  changedEntries,
  getActionColor,
  hasPayload,
  payloadEntries,
  resolveUserLabel,
} from '@modules/settings/lib/activityLog';
import { useTl } from '@app/i18n/literals';

type ActivityLogRowProps = {
  log: AuditLog;
  referenceLabels: ReferenceLabels;
  expanded: boolean;
  onToggle: () => void;
};

/** A brief event row with the complete business changes available on demand. */
export function ActivityLogRow({ log, referenceLabels, expanded, onToggle }: ActivityLogRowProps) {
  return (
    <Fragment>
      <tr
        className={`grid grid-cols-2 gap-3 p-3 md:table-row md:p-0 transition-colors hover:bg-muted
          ${expanded ? 'bg-muted border-b-0' : 'border-b border-border'}`}
      >
        {/* Date / Time */}
        <td className="min-w-0 md:whitespace-nowrap md:py-3 px-1.5">
          <p className="text-xs font-medium text-foreground" dir="ltr">
            {format(new Date(log.created_at), 'yyyy-MM-dd')}
          </p>
          <p className="text-xs text-muted-foreground" dir="ltr">
            {format(new Date(log.created_at), 'HH:mm:ss')}
          </p>
        </td>

        {/* User */}
        <td className="min-w-0 md:whitespace-nowrap md:py-3 px-1.5">
          <ActivityLogUser log={log} />
        </td>

        {/* Action badge */}
        <td className="min-w-0 md:whitespace-nowrap md:py-3 px-1.5">
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${getActionColor(log.action)}`}
          >
            {getActionLabel(log.action)}
          </span>
        </td>

        {/* Table / Module */}
        <td className="min-w-0 md:whitespace-nowrap md:py-3 px-1.5">
          <span className="text-xs font-medium text-foreground">
            {getTableLabel(log.table_name)}
          </span>
        </td>

        {/* Change summary */}
        <td className="col-span-2 min-w-0 md:py-3 px-1.5">
          <ActivityLogSummary
            log={log}
            referenceLabels={referenceLabels}
            expanded={expanded}
            onToggle={onToggle}
          />
        </td>
      </tr>

      {/* Expanded payload */}
      {expanded && <ActivityLogDetails log={log} referenceLabels={referenceLabels} />}
    </Fragment>
  );
}

function getActionLabel(action: string) {
  return actionLabels[action]?.ar || action;
}
function getTableLabel(table: string) {
  return tableLabels[table]?.ar || table;
}

function ActivityLogUser({ log }: Pick<ActivityLogRowProps, 'log'>) {
  const tl = useTl();
  return log.profile ? (
    /* Known user with profile */
    <div className="flex items-center gap-2">
      <div className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 bg-primary/10 text-primary">
        {avatarChar(log.profile)}
      </div>
      <div className="min-w-0">
        <p className="text-xs font-semibold truncate max-w-[120px] text-foreground">
          {displayName(log.profile)}
        </p>
        {log.profile.email && (
          <p className="text-xs truncate max-w-[120px] text-muted-foreground" dir="ltr">
            {log.profile.email}
          </p>
        )}
      </div>
    </div>
  ) : log.user_id ? ( // NOSONAR
    /* user_id exists but no matching profile (deleted user) */
    <div className="flex items-center gap-2">
      <div className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 bg-muted text-muted-foreground">
        <User size={12} />
      </div>
      <div>
        <p className="text-xs text-foreground">{tl('مستخدم محذوف')}</p>
        <p className="text-xs font-mono text-muted-foreground">{log.user_id.slice(0, 8)}…</p>
      </div>
    </div>
  ) : (
    /* No user_id at all — system trigger */
    <div className="flex items-center gap-2">
      <div className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 bg-muted/60 text-muted-foreground">
        <Settings size={12} aria-hidden />
      </div>
      <span className="text-xs text-muted-foreground">{tl('النظام')}</span>
    </div>
  );
}

function ActivityLogSummary({ log, referenceLabels, expanded, onToggle }: ActivityLogRowProps) {
  return (
    <div className="flex items-start gap-1.5">
      <div className="min-w-0 flex-1">
        <p className="mb-1 text-xs font-semibold text-foreground">
          {auditRecordLabel(log, referenceLabels)}
        </p>
        {(log.new_value || log.old_value) && (
          <p
            className="text-xs leading-5 line-clamp-2 break-words text-muted-foreground"
            title={buildChangeSummary(log, referenceLabels)}
          >
            {buildChangeSummary(log, referenceLabels) || '—'}
          </p>
        )}
      </div>
      <ActivityLogToggle log={log} expanded={expanded} onToggle={onToggle} />
    </div>
  );
}

function ActivityLogDetails({
  log,
  referenceLabels,
}: Pick<ActivityLogRowProps, 'log' | 'referenceLabels'>) {
  const tl = useTl();
  function renderActivityDetails() {
    return (
      <div className="p-4 border-t border-border">
        {/* Header: who did what */}
        <div className="flex flex-wrap items-center gap-2 mb-3 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">
            {resolveUserLabel(log.profile, log.user_id)}
          </span>
          <span>{tl('قام بـ')}</span>
          <span
            className={`inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold border ${getActionColor(log.action)}`}
          >
            {getActionLabel(log.action)}
          </span>
          <span>{tl('في')}</span>
          <span className="font-semibold text-foreground">{getTableLabel(log.table_name)}</span>
          <span className="opacity-50 ms-1" dir="ltr">
            — {format(new Date(log.created_at), 'yyyy-MM-dd HH:mm:ss')}
          </span>
        </div>

        <ActivityLogChanges log={log} referenceLabels={referenceLabels} />

        <ActivityLogPayload log={log} referenceLabels={referenceLabels} />

        {log.record_id && (
          <div className="mt-3 rounded-lg border border-border bg-muted/40 p-3">
            <p className="text-xs text-muted-foreground">{tl('معرّف السجل الكامل')}</p>
            <p className="mt-1 text-xs font-mono text-foreground break-all" dir="ltr">
              {log.record_id}
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <tr id={`activity-log-details-${log.id}`} className="block border-b border-border md:table-row">
      <td colSpan={5} className="block p-0 bg-background md:table-cell">
        {renderActivityDetails()}
      </td>
    </tr>
  );
}

function ActivityLogChanges({
  log,
  referenceLabels,
}: Pick<ActivityLogRowProps, 'log' | 'referenceLabels'>) {
  const tl = useTl();
  function renderChangedEntries() {
    return (
      <tbody>
        {changedEntries(log, referenceLabels).map((entry) => (
          <tr key={entry.key} className="border-t border-border">
            <td className="py-2 px-1.5 font-medium text-foreground">{entry.label}</td>
            <td className="py-2 px-1.5 text-muted-foreground whitespace-pre-wrap break-all" dir="auto">
              {entry.before}
            </td>
            <td className="py-2 px-1.5 text-foreground whitespace-pre-wrap break-all" dir="auto">
              {entry.after}
            </td>
          </tr>
        ))}
        {changedEntries(log, referenceLabels).length === 0 && (
          <tr>
            <td colSpan={3} className="p-4 text-center text-muted-foreground">
              {tl('لا توجد تغييرات واضحة للعرض.')}
            </td>
          </tr>
        )}
      </tbody>
    );
  }

  function renderChangesHeader() {
    return (
      <thead className="bg-muted">
        <tr>
          <th className="py-2 px-1.5 text-start font-semibold">{tl('البيان')}</th>
          <th className="py-2 px-1.5 text-start font-semibold">{tl('قبل التعديل')}</th>
          <th className="py-2 px-1.5 text-start font-semibold">{tl('بعد التعديل')}</th>
        </tr>
      </thead>
    );
  }

  return (
    log.action === 'UPDATE' && (
      <div className="rounded-lg border border-border overflow-hidden">
        <table className="data-table data-table-compact w-full text-xs">
          {renderChangesHeader()}
          {renderChangedEntries()}
        </table>
      </div>
    )
  );
}

function ActivityLogPayload({
  log,
  referenceLabels,
}: Pick<ActivityLogRowProps, 'log' | 'referenceLabels'>) {
  const tl = useTl();
  return (
    log.action !== 'UPDATE' && (
      <div>
        <p className="text-xs font-semibold mb-1.5 flex items-center gap-1 text-foreground">
          <span className={log.action === 'DELETE' ? 'text-destructive' : 'text-primary'}>●</span>
          {log.action === 'DELETE' ? tl('البيانات التي تم حذفها') : tl('تفاصيل العملية كاملة')}
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {payloadEntries(log, referenceLabels).map((entry) => (
            <div
              key={entry.key}
              className="min-w-0 rounded-lg border border-border bg-muted/40 p-3"
            >
              <p className="text-xs text-muted-foreground">{entry.label}</p>
              <p
                className="mt-1 text-xs font-medium text-foreground whitespace-pre-wrap break-all"
                dir="auto"
              >
                {entry.value}
              </p>
            </div>
          ))}
          {payloadEntries(log, referenceLabels).length === 0 && (
            <p className="text-xs text-muted-foreground">
              {tl('لا توجد بيانات إضافية مسجلة لهذه العملية.')}
            </p>
          )}
        </div>
      </div>
    )
  );
}

function ActivityLogToggle({
  log,
  expanded,
  onToggle,
}: Pick<ActivityLogRowProps, 'log' | 'expanded' | 'onToggle'>) {
  const tl = useTl();
  return (
    hasPayload(log) && (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-11 flex-shrink-0 gap-1 px-3 text-xs"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={`activity-log-details-${log.id}`}
      >
        <Eye size={13} />
        {expanded ? tl('إخفاء') : tl('عرض الكل')}
        {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
      </Button>
    )
  );
}
