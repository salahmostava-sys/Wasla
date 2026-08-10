import { useState } from 'react';
import { Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';

import { useTemporalContext } from '@app/providers/TemporalContext';
import {
  DashboardBreadcrumbTitle,
  SelectedMonthBadge,
} from '@modules/dashboard/components/DashboardHeaderShared';
import { Button } from '@shared/components/ui/button';
import { DateRangePickerPopover, type DateRange } from '@shared/components/ui/date-picker-range';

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
  const { lang } = useLanguage();
  const { selectedMonth } = useTemporalContext();
  const [dateRange, setDateRange] = useState<DateRange>({
    start: `${selectedMonth}-01`,
    end: `${selectedMonth}-30`,
  });

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <DashboardBreadcrumbTitle />
      </div>

      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <SelectedMonthBadge selectedMonth={selectedMonth} />
          <DateRangePickerPopover
            value={dateRange}
            onChange={setDateRange}
            placeholder={t('dateRangePlaceholder')}
            label=""
            locale={lang}
            className="w-auto"
          />
        </div>
        {onExportReport && (
          <Button type="button" variant="outline" size="sm" className="gap-1.5 h-9 shrink-0" onClick={() => void onExportReport()}>
            <Download size={14} /> {t('executiveReport', 'التقرير التنفيذي')}
          </Button>
        )}
      </div>
    </div>
  );
}
