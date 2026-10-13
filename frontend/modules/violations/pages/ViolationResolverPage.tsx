import { useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileWarning, ArrowRight, UploadCloud, Send } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@app/providers/LanguageContext';
import { Button } from '@shared/components/ui/button';
import { useViolationTable } from '@modules/violations/hooks/useViolationTable';
import ViolationSearchTab from '@modules/violations/components/ViolationSearchTab';
import ViolationFilters from '@modules/violations/components/ViolationFilters';
import ViolationTable from '@modules/violations/components/ViolationTable';
import ResolveViolationModal from '@modules/violations/components/ResolveViolationModal';
import { ViolationImportDialog } from '@modules/violations/components/ViolationImportDialog';
import { ViolationReviewQueue } from '@modules/violations/components/ViolationReviewQueue';
import { RentalViolationChargesTab } from '@modules/violations/components/RentalViolationChargesTab';
import { SendUnpaidViolationsDialog } from '@modules/violations/components/SendUnpaidViolationsDialog';
import { savedViolationsCountLabel } from '@modules/violations/lib/violationUtils';
import {
  VIOLATION_IMPORT_TEMPLATE_HEADERS,
  buildViolationExportRows,
} from '@modules/violations/lib/violationTableColumns';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import { FileActionsMenu } from '@shared/components/table/FileActionsMenu';
import { DropdownMenuItem } from '@shared/components/ui/dropdown-menu';
import { downloadAoaWorkbook, downloadJsonWorkbook } from '@shared/lib/xlsx';
import { PageHeader } from '@shared/components/layout/PageScaffold';
import { printHtmlTable } from '@shared/lib/printTable';
import { formatStandardDateTime } from '@shared/lib/formatters';
import { toast } from '@shared/components/ui/sonner';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import { violationQueryKeys } from '@shared/lib/queryKeys/violations';

const ViolationResolverPage = () => {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const v = useViolationTable();
  const queryClient = useQueryClient();
  const [importOpen, setImportOpen] = useState(false);
  const [sendUnpaidOpen, setSendUnpaidOpen] = useState(false);
  // Print needs the rendered table element; ViolationTable owns it, so reach it through
  // the wrapper rather than threading a ref through the component's props.
  const tableWrapperRef = useRef<HTMLDivElement>(null);

  const unpaidCount = useMemo(() => {
    return v.filteredSortedViolations.filter((item) => item.payment_status !== 'paid').length;
  }, [v.filteredSortedViolations]);

  /** Exports exactly the rows and columns currently on screen, filters included. */
  const handleExportViolations = async () => {
    try {
      const rows = buildViolationExportRows(v.filteredSortedViolations);
      if (rows.length === 0) {
        toast.error(t('pageUiNoExportData'));
        return;
      }
      await downloadJsonWorkbook(rows, {
        sheetName: 'المخالفات',
        fileName: `المخالفات_${formatStandardDateTime().slice(0, 10)}.xlsx`,
      });
    } catch (error) {
      logError('[Violations] export failed', error);
      toast.error(t('pageUiExportFailed'), { description: getErrorMessage(error) });
    }
  };

  /** A blank sheet with the columns the importer reads, so the ops team can fill one in by hand. */
  const handleViolationTemplate = async () => {
    try {
      await downloadAoaWorkbook([VIOLATION_IMPORT_TEMPLATE_HEADERS], {
        sheetName: 'قالب المخالفات',
        fileName: 'قالب_استيراد_المخالفات.xlsx',
      });
    } catch (error) {
      logError('[Violations] template failed', error);
      toast.error(t('pageUiTemplateFailed'), { description: getErrorMessage(error) });
    }
  };

  const handlePrintViolations = () => {
    const table = tableWrapperRef.current?.querySelector('table');
    if (!table) {
      toast.error(t('pageUiNoPrintTable'));
      return;
    }
    printHtmlTable(table, {
      title: t('pageUiViolationPrintTitle'),
      subtitle: t('pageUiViolationPrintSubtitle', { count: v.filteredSortedViolations.length, date: formatStandardDateTime() }),
    });
  };

  if (v.violationsError && !v.violationsLoading) {
    return (
      <div className="space-y-5" dir={isRTL ? 'rtl' : 'ltr'}>
        <QueryErrorRetry
          error={v.violationsError}
          onRetry={() => v.refetchViolations().catch(() => {})}
          title={t('unableToLoadViolations')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5" dir={isRTL ? 'rtl' : 'ltr'}>
      <PageHeader
        breadcrumbs={[t('operations'), t('violationQuery')]}
        breadcrumbLabel={t('currentPagePath')}
        title={(
          <>
            <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-destructive/10">
              <FileWarning className="text-destructive" size={22} aria-hidden="true" />
            </span>
            {t('violationQuery')}
          </>
        )}
      />

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 border-b border-border/60 pb-3" role="tablist" aria-label={t('violationQuery')}>
          <Button role="tab" aria-selected={v.activeTab === 'search'} variant={v.activeTab === 'search' ? 'default' : 'outline'} className="h-10" onClick={() => v.setActiveTab('search')}>
            {t('violationQuery')}
          </Button>
          <Button role="tab" aria-selected={v.activeTab === 'review'} variant={v.activeTab === 'review' ? 'default' : 'outline'} className="h-10" onClick={() => v.setActiveTab('review')}>
            {t('violationReview')}
          </Button>
          <Button
            role="tab"
            aria-selected={v.activeTab === 'saved'}
            variant={v.activeTab === 'saved' ? 'default' : 'outline'}
            className="h-10"
            onClick={() => {
              v.setActiveTab('saved');
              v.fetchViolations();
            }}
          >
            {t('stagedViolations')}
          </Button>
          <Button
            role="tab"
            aria-selected={v.activeTab === 'rental'}
            variant={v.activeTab === 'rental' ? 'default' : 'outline'}
            className="h-10"
            onClick={() => v.setActiveTab('rental')}
          >
            {t('pageUiRentalViolations')}
          </Button>
        </div>

        {v.activeTab === 'search' && (
          <ViolationSearchTab
            form={v.form}
            setForm={v.setForm}
            suggestions={v.suggestions}
            showSuggestions={v.showSuggestions}
            setShowSuggestions={v.setShowSuggestions}
            suggRef={v.suggRef}
            selectVehicle={v.selectVehicle}
            handleSearch={v.handleSearch}
            handleReset={v.handleReset}
            searching={v.searching}
            noVehicle={v.noVehicle}
            results={v.results}
            dateDisplay={v.dateDisplay}
            perms={v.perms}
            assigningEmployeeId={v.assigningEmployeeId}
            handleAssign={v.handleAssign}
            handleDeleteSearchResultRow={v.handleDeleteSearchResultRow}
            handleTransferSearchRowToSaved={v.handleTransferSearchRowToSaved}
            deletingSearchDeductionId={v.deletingSearchDeductionId}
            setResults={v.setResults}
            setNoVehicle={v.setNoVehicle}
            setAssigningEmployeeId={v.setAssigningEmployeeId}
          />
        )}

        {v.activeTab === 'review' && (
          <ViolationReviewQueue
            canEdit={v.perms.can_edit}
            canDelete={v.perms.can_delete}
            onImport={() => setImportOpen(true)}
            onTransferred={() => {
              v.fetchViolations();
              // A transfer can create lessor charges as well as payroll deductions,
              // so both destinations are refreshed rather than only the staged table.
              queryClient.invalidateQueries({ queryKey: violationQueryKeys.rentalCharges(v.uid) }).catch(() => {});
            }}
          />
        )}

        {v.activeTab === 'rental' && (
          <RentalViolationChargesTab canEdit={v.perms.can_edit} canDelete={v.perms.can_delete} />
        )}

        {/* ── Violations Management ── */}
        {v.activeTab === 'saved' && (
          <div className="overflow-hidden rounded-lg border border-border/70 bg-card shadow-sm">
            <div className="flex flex-col gap-3 border-b border-border/50 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="shrink-0">
                <h2 className="text-sm font-semibold text-foreground">
                  {t('stagedViolationsTitle')}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {t('stagedViolationsDesc')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  className="h-8 text-xs gap-1.5"
                  // The server requires violation_resolver write to send, so a
                  // view-only account must not be walked into a 403 after filling
                  // the dialog in.
                  disabled={!v.perms.can_edit || unpaidCount === 0}
                  onClick={() => setSendUnpaidOpen(true)}
                >
                  <Send size={13} aria-hidden /> {t('pageUiNotifyRiders', { count: unpaidCount })}
                </Button>
                <FileActionsMenu
                  onExport={handleExportViolations}
                  onDownloadTemplate={handleViolationTemplate}
                  onPrint={handlePrintViolations}
                  hideImport
                  labels={{
                    export: t('pageUiExportExcel'),
                    template: t('pageUiImportTemplate'),
                    print: t('pageUiPrintLog'),
                  }}
                  extraMenuItems={v.perms.can_edit ? (
                    <DropdownMenuItem
                      onClick={() => setImportOpen(true)}
                      className="flex flex-row items-center gap-2 text-right justify-start cursor-pointer"
                    >
                      <UploadCloud size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
                      <span>{t('pageUiImportViolations')}</span>
                    </DropdownMenuItem>
                  ) : null}
                />
                <Button type="button" variant="outline" size="sm" className="h-8 text-xs gap-1" onClick={() => v.setActiveTab('search')}>
                  <ArrowRight size={13} aria-hidden /> {t('backToQuery')}
                </Button>
              </div>
            </div>
            <ViolationFilters
              className="border-x-0 border-b-0 border-t border-border/50 px-5 py-3"
              savedSearch={v.savedSearch}
              setSavedSearch={v.setSavedSearch}
              savedStatusFilter={v.savedStatusFilter}
              setSavedStatusFilter={v.setSavedStatusFilter}
              resultLabel={v.violationsLoading
                ? savedViolationsCountLabel(true, v.violations.length)
                : t('pageUiRecordCount', { visible: v.filteredSortedViolations.length.toLocaleString('en-US'), total: v.violations.length.toLocaleString('en-US') })}
              onReset={() => {
                v.setSavedSearch('');
                v.setSavedStatusFilter('all');
              }}
            />

            <div ref={tableWrapperRef}>
              <ViolationTable
                violationsLoading={v.violationsLoading}
                filteredSortedViolations={v.filteredSortedViolations}
                toggleVSort={v.toggleVSort}
                vSortField={v.vSortField}
                vSortDir={v.vSortDir}
                perms={v.perms}
                openEditViolation={v.openEditViolation}
                handleDeleteViolation={v.handleDeleteViolation}
                handleDeleteViolations={v.handleDeleteViolations}
                handlePaymentStatusChange={v.handlePaymentStatusChange}
                deletingId={v.deletingId}
              />
            </div>
          </div>
        )}

        <ResolveViolationModal
          editDialogOpen={v.editDialogOpen}
          setEditDialogOpen={v.setEditDialogOpen}
          editForm={v.editForm}
          setEditForm={v.setEditForm}
          editSaving={v.editSaving}
          handleSaveEdit={v.handleSaveEdit}
          perms={v.perms}
        />

        <ViolationImportDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          onImported={() => {
            v.refetchViolations().catch(() => {});
            queryClient.invalidateQueries({ queryKey: violationQueryKeys.reviewQueue(v.uid) }).catch(() => {});
            v.setActiveTab('review');
          }}
        />

        <SendUnpaidViolationsDialog
          open={sendUnpaidOpen}
          onOpenChange={setSendUnpaidOpen}
          violations={v.filteredSortedViolations}
        />
      </div>
    </div>
  );
};

export default ViolationResolverPage;
