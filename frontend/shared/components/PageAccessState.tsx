import { ShieldAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';
import { SkeletonPage } from '@shared/components/ui/skeleton';

/** حالة التحميل الأولية لصفحة أثناء انتظار المصادقة والصلاحيات (skeleton بدل spinner — DESIGN.md §4). */
export function PageLoadingState() {
  const { t } = useTranslation();
  return <SkeletonPage label={t('loading')} />;
}

/** رسالة "غير مصرح بالوصول" لصفحة لا يملك المستخدم صلاحية عرضها. */
export function PageAccessDeniedState({
  message,
  dir,
}: Readonly<{ message: string; dir?: 'rtl' | 'ltr' }>) {
  const { t } = useTranslation();
  const { lang } = useLanguage();
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-3 text-center" dir={dir}>
      <ShieldAlert size={40} className="text-destructive" />
      <p className="text-lg font-semibold">{t('accessDenied')}</p>
      <p className="text-sm text-muted-foreground">
        {lang === 'ar' && message ? message : t('accessDeniedDefault')}
      </p>
    </div>
  );
}
