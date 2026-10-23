import { Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useTemporalContext } from '@app/providers/TemporalContext';
import {
  DashboardBreadcrumbTitle,
  SelectedMonthBadge,
} from '@modules/dashboard/components/DashboardHeaderShared';
import { Button } from '@shared/components/ui/button';

export type DashboardPerformanceTabKey = 'overview';

type DashboardPerformanceHeaderProps = {
  activeTab?: DashboardPerformanceTabKey;
  onTabChange?: (tab: DashboardPerformanceTabKey) => void;
  onPrefetchIntent?: () => void;
  onExportReport?: () => void | Promise<void>;
};

export function DashboardPerformanceHeader({
  onExportReport,
}: Readonly<DashboardPerformanceHeaderProps>) {
  const { t } = useTranslation();
  const { selectedMonth } = useTemporalContext();

  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <DashboardBreadcrumbTitle />
      <div className="flex flex-wrap items-center gap-2">
        <SelectedMonthBadge selectedMonth={selectedMonth} />
        {onExportReport && (
          <Button type="button" variant="outline" size="sm" className="gap-1.5 h-9 shrink-0" onClick={() => void onExportReport()}>
            <Download size={14} aria-hidden /> {t('executiveReport')}
          </Button>
        )}
      </div>
    </div>
  );
}
