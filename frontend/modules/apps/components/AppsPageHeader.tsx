import { Plus, Smartphone } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@shared/components/layout/PageScaffold';

interface AppsPageHeaderProps {
  canEdit: boolean;
  onAdd: () => void;
}

export const AppsPageHeader = ({ canEdit, onAdd }: Readonly<AppsPageHeaderProps>) => {
  const { t } = useTranslation();

  return (
    <PageHeader
      breadcrumbs={[t('home'), t('apps')]}
      breadcrumbLabel={t('currentPagePath')}
      title={<><Smartphone size={18} className="text-primary" aria-hidden />{t('platformArchiveTitle')}</>}
      description={t('platformArchiveDescription')}
      actions={canEdit ? (
        <Button onClick={onAdd} className="gap-2" type="button">
          <Plus size={16} aria-hidden /> {t('addPlatform')}
        </Button>
      ) : null}
    />
  );
};
