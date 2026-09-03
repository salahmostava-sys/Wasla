import React from 'react';
import { OrdersSummaryTable } from '@modules/orders/components/OrdersSummaryTable';
import { useAppColors } from '@shared/hooks/useAppColors';
import { useMonthSummaryTab } from '@modules/orders/hooks/useMonthSummaryTab';
import { shortName } from '@modules/orders/lib/text';
import { MonthSummaryStats } from '@modules/orders/components/MonthSummaryStats';

export const MonthSummaryTab = React.memo((_props: Readonly<{ actionsContainer?: HTMLElement | null }>) => {
  const m = useMonthSummaryTab();
  const { apps: appColorsList } = useAppColors();

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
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
      </div>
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
            employeeTargets={m.employeeTargets}
            daysInMonth={m.days}
            year={m.year}
            month={m.month}
          />
        </div>
      </div>
    </div>
  );
});

MonthSummaryTab.displayName = 'MonthSummaryTab';
