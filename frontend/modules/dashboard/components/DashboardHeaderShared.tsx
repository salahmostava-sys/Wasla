import { Calendar } from 'lucide-react';
import { format } from 'date-fns';
import { ar, enUS } from 'date-fns/locale';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';

/**
 * عنوان لوحة التحكم مع مسار التنقل (breadcrumb) والتاريخ الحالي — مشترك بين
 * DashboardHeader و DashboardPerformanceHeader.
 */
export function DashboardBreadcrumbTitle() {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const locale = lang === 'ar' ? ar : enUS;

  return (
    <div className="min-w-0">
      <h1 className="page-title">{t('dashboard')}</h1>
      <p className="page-subtitle mt-0.5">
        {format(new Date(), 'EEEE، d MMMM yyyy', { locale })}
      </p>
    </div>
  );
}

/** شارة تعرض الشهر المختار حالياً — مشتركة بين رأسي لوحة التحكم. */
export function SelectedMonthBadge({ selectedMonth }: Readonly<{ selectedMonth: string }>) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  const locale = lang === 'ar' ? ar : enUS;

  return (
    <div className="flex h-9 shrink-0 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm text-muted-foreground">
      <Calendar size={14} aria-hidden />
      <span>{t('monthlyData')}:</span>
      <span className="font-semibold text-foreground">
        {format(new Date(`${selectedMonth}-01`), 'MMMM yyyy', { locale })}
      </span>
    </div>
  );
}
