import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DestructiveConfirmDialog } from '@shared/components/DestructiveConfirmDialog';
import { OrdersGridTable } from '@modules/orders/components/OrdersGridTable';
import { OrdersCellPopover } from '@modules/orders/components/OrdersCellPopover';
import { useAppColors } from '@shared/hooks/useAppColors';
import { useSpreadsheetGrid } from '@modules/orders/hooks/useSpreadsheetGrid';
import { isPastMonth } from '@modules/orders/lib/dateMonth';
import { shortName } from '@modules/orders/lib/text';
import { OrdersSpreadsheetHint, OrdersSpreadsheetToolbar } from '@modules/orders/components/OrdersSpreadsheetToolbar';
import { ImportPlatformDialog } from '@modules/orders/components/ImportPlatformDialog';
import { BulkDeleteOrdersDialog } from '@modules/orders/components/BulkDeleteOrdersDialog';
import { NameMappingDialog } from '@modules/orders/components/NameMappingDialog';
import { OrdersImportHistorySummary } from '@modules/orders/components/OrdersImportHistorySummary';
import { TelegramOrdersSendDialog } from '@modules/orders/components/TelegramOrdersSendDialog';
import { previewRiderDailyBatch, sendRiderDailyBatch } from '@services/telegramService';

export const SpreadsheetGridTab = React.memo(({
  actionsContainer,
}: Readonly<{ actionsContainer?: HTMLElement | null }>) => {
  const g = useSpreadsheetGrid();
  const { t } = useTranslation();
  const { apps: appColorsList } = useAppColors();
  const [showTelegramSendDialog, setShowTelegramSendDialog] = useState(false);

  return (
    <div className="flex flex-col gap-2">
      <OrdersSpreadsheetToolbar
        appColorsList={appColorsList}
        apps={g.apps}
        search={g.search}
        onSearchChange={g.setSearch}
        monthGrandTotal={g.monthGrandTotal}
        allPlatformsGrandTotal={g.allPlatformsGrandTotal}
        monthDailyAvg={g.monthDailyAvg}
        filteredEmployeesCount={g.filteredEmployees.length}
        activeRidersCount={g.activeRidersCount}
        recordedDaysCount={g.recordedDaysCount}
        platformFilter={g.platformFilter}
        onPlatformFilter={g.setPlatformFilter}
        platformOrderTotals={g.platformOrderTotals}
        onExport={g.exportExcel}
        onTemplate={g.handleTemplate}
        onImportFile={g.handleImportFile}
        onPrint={g.handlePrint}
        onSave={g.handleSave}
        onLockMonth={g.handleLockMonth}
        onBulkDelete={() => g.setShowBulkDeleteDialog(true)}
        canEdit={g.permissions.can_edit}
        canShowSave={g.permissions.can_edit && !g.isMonthLocked}
        canShowLock={g.permissions.can_edit && isPastMonth(g.year, g.month) && !g.isMonthLocked}
        saving={g.saving}
        lockingMonth={g.lockingMonth}
        isMonthLocked={g.isMonthLocked}
        onOpenTelegramSend={() => setShowTelegramSendDialog(true)}
        actionsContainer={actionsContainer}
      />

      <OrdersSpreadsheetHint isMonthLocked={g.isMonthLocked} />
      <OrdersImportHistorySummary batches={g.importHistory} onDelete={g.handleDeleteImportBatch} />

      <OrdersGridTable
        loading={g.loading}
        tableRef={g.tableRef}
        seqColMin={g.seqColMin}
        repColMin={g.repColMin}
        days={g.days}
        year={g.year}
        month={g.month}
        today={g.today}
        filteredEmployees={g.filteredEmployees}
        visibleApps={g.visibleApps}
        appColorsList={appColorsList}
        expandedEmp={g.expandedEmp}
        cellPopover={g.cellPopover}
        canEditMonth={g.canEditMonth}
        dayArr={g.dayArr}
        getVal={g.getVal}
        getActiveApps={g.getActiveApps}
        empDayTotal={g.empDayTotal}
        empMonthTotal={g.empMonthTotal}
        empAppMonthTotal={g.empAppMonthTotal}
        shortName={shortName}
        toggleExpand={g.toggleExpand}
        handleCellClick={g.handleCellClick}
        searchActive={g.search.trim().length > 0}
        renderAllRows={g.printingAllRows}
      />

      {g.cellPopover && (
        <OrdersCellPopover
          state={g.cellPopover}
          apps={g.apps}
          data={g.data}
          appColorsList={appColorsList}
          canEdit={g.canEditMonth}
          onApply={g.handlePopoverApply}
          onClose={() => g.setCellPopover(null)}
        />
      )}

      <DestructiveConfirmDialog
        open={g.pendingMonthShift !== null}
        title={t('spreadsheetDiscardTitle')}
        description={t('spreadsheetDiscardDescription')}
        confirmLabel={t('discardChanges')}
        pending={false}
        onOpenChange={(open) => { if (!open) g.setPendingMonthShift(null); }}
        onConfirm={g.confirmDiscardMonthEdits}
      />

      <ImportPlatformDialog
        open={g.showImportDialog}
        apps={g.apps}
        onConfirm={g.handleImportConfirm}
        onCancel={g.handleImportCancel}
      />

      <BulkDeleteOrdersDialog
        open={g.showBulkDeleteDialog}
        employees={g.employees}
        apps={g.apps}
        year={g.year}
        month={g.month}
        onConfirm={g.handleBulkDelete}
        onCancel={() => g.setShowBulkDeleteDialog(false)}
      />

      <NameMappingDialog
        open={g.showNameMappingDialog}
        unmatched={g.unmatchedNames}
        onConfirm={g.handleNameMappingConfirm}
        onCancel={g.handleNameMappingCancel}
      />

      <TelegramOrdersSendDialog
        open={showTelegramSendDialog}
        employees={g.allEmployeesWithAssignmentsOrOrders}
        filteredEmployees={g.filteredEmployees}
        onCancel={() => setShowTelegramSendDialog(false)}
        onPreview={previewRiderDailyBatch}
        onSend={sendRiderDailyBatch}
      />
    </div>
  );
});

SpreadsheetGridTab.displayName = 'SpreadsheetGridTab';
