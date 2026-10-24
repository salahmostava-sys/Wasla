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
