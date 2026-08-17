import React from 'react';
import { TrendingUp, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { OrdersMonthNavigator } from '@modules/orders/components/OrdersMonthNavigator';
import { OrdersSummaryTable } from '@modules/orders/components/OrdersSummaryTable';
import { useAppColors } from '@shared/hooks/useAppColors';
import { useMonthSummaryTab } from '@modules/orders/hooks/useMonthSummaryTab';
import { monthLabel } from '@modules/orders/lib/dateMonth';
import { shortName } from '@modules/orders/lib/text';
import { MonthSummaryStats } from '@modules/orders/components/MonthSummaryStats';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';

export const MonthSummaryTab = React.memo(() => {
  const m = useMonthSummaryTab();
  const { apps: appColorsList } = useAppColors();
  const { t } = useTranslation();
  const { lang } = useLanguage();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 border border-border bg-card px-3 py-1.5 rounded-2xl">
          <TrendingUp size={14} className="text-primary" />
          <span className="text-sm font-semibold text-foreground">{t('monthSummary')}</span>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/salaries"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-primary/40 bg-[var(--ds-field-bg)] px-3 text-xs font-bold text-primary transition-colors hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Wallet size={13} />
            {t('calculatePayroll')}
          </Link>
          <OrdersMonthNavigator label={monthLabel(m.year, m.month, lang)} onPrev={m.prevMonth} onNext={m.nextMonth} />
        </div>
      </div>

      <MonthSummaryStats
        loading={m.loading}
        apps={m.apps}
        appColorsList={appColorsList}
        employeesCount={m.employees.length}
        grandTotal={m.grandTotal}
        targets={m.targets}
        setTargets={m.setTargets}
        employeeTargets={m.employeeTargets}
        setEmployeeTargets={m.setEmployeeTargets}
        appGrandTotal={m.appGrandTotal}
        saveTargets={m.saveTargets}
        savingTarget={m.savingTarget}
        canEdit={m.permissions.can_edit}
        isMonthLocked={m.isMonthLocked}
      />

      <div className="bg-card shadow-card overflow-hidden rounded-2xl">
        <div className="overflow-x-auto">
          <OrdersSummaryTable
            loading={m.loading}
            apps={m.apps}
            appColorsList={appColorsList}
            sortedEmployees={m.sortedEmployees}
            employeesCount={m.employees.length}
            data={m.data}
            dayArr={m.dayArr}
            empTotal={m.empTotal}
            appGrandTotal={m.appGrandTotal}
            grandTotal={m.grandTotal}
            shortName={shortName}
            sortField={m.sortField}
            sortDir={m.sortDir}
            onSort={m.handleSort}
          />
        </div>
      </div>
    </div>
  );
});

MonthSummaryTab.displayName = 'MonthSummaryTab';
