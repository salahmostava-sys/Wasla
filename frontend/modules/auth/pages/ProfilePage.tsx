import { User } from 'lucide-react';
import ProfileSettingsContent from '@modules/settings/components/ProfileSettingsContent';
import { useLanguage } from '@app/providers/LanguageContext';
import { useTranslation } from 'react-i18next';

/** صفحة مستقلة: أي مستخدم مسجّل (له دور) يصل إليها دون صلاحية «الإعدادات». */
const ProfilePage = () => {
  const { isRTL } = useLanguage();
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 animate-fade-in" dir={isRTL ? 'rtl' : 'ltr'}>
      <header className="border-b border-border pb-5">
        <nav className="page-breadcrumb">
          <span>{t('home')}</span>
          <span className="page-breadcrumb-sep">/</span>
          <span>{t('profile')}</span>
        </nav>
        <h1 className="page-title flex items-center gap-2">
          <User size={20} /> {t('profile')}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          {t('profileDescription')}
        </p>
      </header>
      <ProfileSettingsContent omitPageHeading />
    </div>
  );
};

export default ProfilePage;
