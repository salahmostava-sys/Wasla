import { PageHeader } from '@shared/components/layout/PageScaffold';
import { User } from 'lucide-react';
import ProfileSettingsContent from '@modules/settings/components/ProfileSettingsContent';
import { useLanguage } from '@app/providers/LanguageContext';
import { useTranslation } from 'react-i18next';

/** صفحة مستقلة: أي مستخدم مسجّل (له دور) يصل إليها دون صلاحية «الإعدادات». */
const ProfilePage = () => {
  const { isRTL } = useLanguage();
  const { t } = useTranslation();
  return (
    <div className="ds-page-stack mx-auto w-full max-w-5xl" dir={isRTL ? 'rtl' : 'ltr'}>
      <PageHeader
        breadcrumbs={[t('home'), t('profile')]}
        breadcrumbLabel={t('currentPagePath')}
        title={<><User aria-hidden />{t('profile')}</>}
        description={t('profileDescription')}
      />
      <ProfileSettingsContent omitPageHeading />
    </div>
  );
};

export default ProfilePage;
