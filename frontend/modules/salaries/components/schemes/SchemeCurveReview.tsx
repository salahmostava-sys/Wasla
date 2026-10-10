import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { cn } from '@shared/lib/utils';
import type { SchemeCurveReport } from '@modules/salaries/lib/schemeCurveCheck';

/**
 * يعرض الراتب عند حدود الشرائح بنفس معادلة المحرك قبل الحفظ، ويبرز أي نقطة
 * ينخفض عندها الراتب رغم زيادة الطلبات — الخطأ الذي لا يظهر من قراءة الشرائح.
 */
export function SchemeCurveReview({ report }: Readonly<{ report: SchemeCurveReport }>) {
  const { t } = useTranslation();
  if (!report.points.length) return null;

  const hasIssues = report.issues.length > 0;

  return (
    <div
      className={cn(
        'rounded-lg border p-3 space-y-2',
        hasIssues ? 'border-destructive/40 bg-destructive/5' : 'border-border/50 bg-muted/30',
      )}
    >
      <div className="flex items-center gap-1.5">
        {hasIssues ? (
          <AlertTriangle size={13} className="text-destructive shrink-0" aria-hidden />
        ) : (
          <CheckCircle2 size={13} className="text-emerald-600 shrink-0" aria-hidden />
        )}
        <p className="text-xs font-medium">
          {hasIssues ? t('formUiCurveIssues', { issues: report.issues.length }) : t("formUiCurveHealthy")}
        </p>
      </div>

      {hasIssues && (
        <ul className="space-y-1 ps-1">
          {report.issues.map((issue) => (
            <li key={`${issue.kind}-${issue.orders}`} className="text-[11px] leading-relaxed text-destructive">
              {issue.message}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-1">
        {report.points.map((point) => (
          <span
            key={point.orders}
            title={t('formUiCurvePoint', { orders: point.orders, salary: point.salary })}
            className={cn(
              'flex flex-col items-center rounded border px-1.5 py-0.5 leading-tight',
              point.dropped
                ? 'border-destructive/50 bg-destructive/10 text-destructive'
                : 'border-border/60 bg-background text-muted-foreground',
            )}
          >
            <span className="text-xs opacity-70">{point.orders}</span>
            <span className="text-[10px] font-semibold">{point.salary}</span>
          </span>
        ))}
      </div>

      <p className="text-[10px] text-muted-foreground">
        {t("formUiCurveLegend")}
      </p>
    </div>
  );
}
