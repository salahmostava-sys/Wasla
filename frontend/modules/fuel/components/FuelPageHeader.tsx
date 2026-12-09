import { PageHeader } from '@shared/components/layout/PageScaffold';
import type { ReactNode } from 'react';
import { Activity, Calendar } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FUEL_PAGE_MONTHS } from '@modules/fuel/lib/fuelMonthOptions';

type FuelPageHeaderProps = {
  selectedMonth: string;
  selectedYear: string;
  toolbarEnd?: ReactNode;
  title?: string;
  subtitle?: string;
};

export function FuelPageHeader({
  selectedMonth,
  selectedYear,
  toolbarEnd,
  title,
  subtitle,
}: Readonly<FuelPageHeaderProps>) {
  const { t } = useTranslation();
  const monthLabel = FUEL_PAGE_MONTHS.find(m => m.v === selectedMonth)?.l || selectedMonth;
  const pageTitle = title || t('fuelPageTitle');
  const pageSubtitle = subtitle || t('fuelPageSubtitle');

  return (
    <PageHeader
      breadcrumbs={[t('home'), pageTitle]}
      breadcrumbLabel={t('currentPagePath')}
      title={<><Activity aria-hidden />{pageTitle}</>}
      titleClassName="text-xl"
      description={pageSubtitle}
      actions={(
        <>
          <span className="inline-flex items-center gap-2 rounded-lg border border-border bg-muted px-3 py-1 text-xs font-bold text-muted-foreground">
            <Calendar size={13} aria-hidden />
            {t('fuelPeriod', { month: monthLabel, year: selectedYear })}
          </span>
          {toolbarEnd}
        </>
      )}
    />
  );
}
