import { useState, useMemo, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Clock3, CreditCard, FileWarning, ListChecks, ArrowRight, UploadCloud } from 'lucide-react';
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

const ViolationResolverPage = () => {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const v = useViolationTable();
  const queryClient = useQueryClient();
  const [importOpen, setImportOpen] = useState(false);
  // Print needs the rendered table element; ViolationTable owns it, so reach it through
  // the wrapper rather than threading a ref through the component's props.
  const tableWrapperRef = useRef<HTMLDivElement>(null);

  /** Exports exactly the rows and columns currently on screen, filters included. */
  const handleExportViolations = async () => {
    try {
      const rows = buildViolationExportRows(v.filteredSortedViolations, v.isViolationConvertedToAdvance);
      if (rows.length === 0) {
        toast.error('لا توجد بيانات للتصدير');
        return;
      }
      await downloadJsonWorkbook(rows, {
        sheetName: 'المخالفات',
        fileName: `المخالفات_${formatStandardDateTime().slice(0, 10)}.xlsx`,
      });
    } catch (error) {
      logError('[Violations] export failed', error);
      toast.error('فشل التصدير', { description: getErrorMessage(error) });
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
      toast.error('فشل تحميل القالب', { description: getErrorMessage(error) });
    }
  };

  const handlePrintViolations = () => {
    const table = tableWrapperRef.current?.querySelector('table');
    if (!table) {
      toast.error('لا يوجد جدول للطباعة');
      return;
    }
    printHtmlTable(table, {
      title: 'سجل المخالفات المرورية',
      subtitle: `${v.filteredSortedViolations.length} مخالفة — ${formatStandardDateTime()}`,
    });
  };

  const statItems = useMemo(() => [
    { key: 'total' as const, label: t('totalViolations'), icon: ListChecks, tone: 'text-primary bg-primary/10' },
    { key: 'pending' as const, label: t('pending'), icon: Clock3, tone: 'text-warning bg-warning/10' },
    { key: 'approved' as const, label: t('approved'), icon: BadgeCheck, tone: 'text-success bg-success/10' },
    { key: 'converted' as const, label: t('convertedToAdvance'), icon: CreditCard, tone: 'text-violet-700 bg-violet-100 dark:text-violet-300 dark:bg-violet-950/40' },
  ], [t]);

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
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {statItems.map(({ key, label, icon: Icon, tone }) => (
            <div key={key} className="flex min-h-24 items-center justify-between rounded-lg border border-border/70 bg-card px-4 py-3 shadow-sm">
              <div>
                <p className="text-sm font-medium text-muted-foreground">{label}</p>
                <p className="mt-1 text-2xl font-bold text-foreground">{v.violationStats[key].toLocaleString('en-US')}</p>
              </div>
              <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${tone}`}>
                <Icon size={19} />
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-border/60 pb-3">
          <Button variant={v.activeTab === 'search' ? 'default' : 'outline'} className="h-10" onClick={() => v.setActiveTab('search')}>
            {t('violationQuery')}
          </Button>
          <Button
            variant={v.activeTab === 'saved' ? 'default' : 'outline'}
            className="h-10"
            onClick={() => {
              v.setActiveTab('saved');
              v.fetchViolations();
            }}
          >
            {t('stagedViolations')}
          </Button>
          <span className="hidden text-sm text-muted-foreground lg:inline">
            {t('queryTabHint')}
          </span>
        </div>

        {v.activeTab === 'search' && (
          <div className="space-y-4">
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
          <ViolationReviewQueue
            canEdit={v.perms.can_edit}
            canDelete={v.perms.can_delete}
            onImport={() => setImportOpen(true)}
            onTransferred={v.fetchViolations}
          />
          </div>
        )}

        {/* ── Violations Management ── */}
        {v.activeTab === 'saved' && (
        <div className="overflow-hidden rounded-lg border border-border/70 bg-card shadow-sm">
          <div className="px-5 py-3 border-b border-border/50 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                {t('stagedViolationsTitle')}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {t('stagedViolationsDesc')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {/* Import is an extra item rather than FileActionsMenu's own `onImportFile`
                  because the violations import has its own review-before-saving dialog with
                  its own picker — letting the menu pick the file first would open two file
                  dialogs and throw the chosen file away. */}
              <FileActionsMenu
                onExport={handleExportViolations}
                onDownloadTemplate={handleViolationTemplate}
                onPrint={handlePrintViolations}
                hideImport
                labels={{
                  export: 'تصدير Excel',
                  template: 'تحميل قالب الاستيراد',
                  print: 'طباعة السجل',
                }}
                extraMenuItems={v.perms.can_edit ? (
                  <DropdownMenuItem
                    onClick={() => setImportOpen(true)}
                    className="flex flex-row items-center gap-2 text-right justify-start cursor-pointer"
                  >
                    <UploadCloud size={14} className="text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>استيراد ملف المخالفات</span>
                  </DropdownMenuItem>
                ) : null}
              />
              <Button type="button" variant="outline" size="sm" className="h-8 text-xs gap-1" onClick={() => v.setActiveTab('search')}>
                <ArrowRight size={13} aria-hidden /> {t('backToQuery')}
              </Button>
            </div>
          </div>

          <ViolationFilters
            savedSearch={v.savedSearch}
            setSavedSearch={v.setSavedSearch}
            savedStatusFilter={v.savedStatusFilter}
            setSavedStatusFilter={v.setSavedStatusFilter}
            resultLabel={v.violationsLoading
              ? savedViolationsCountLabel(true, v.violations.length)
              : `${v.filteredSortedViolations.length.toLocaleString('en-US')} من ${v.violations.length.toLocaleString('en-US')} سجل`}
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
              isViolationConvertedToAdvance={v.isViolationConvertedToAdvance}
              openEditViolation={v.openEditViolation}
              handleDeleteViolation={v.handleDeleteViolation}
              handleDeleteViolations={v.handleDeleteViolations}
              handleConvertToAdvance={v.handleConvertToAdvance}
              deletingId={v.deletingId}
              convertingId={v.convertingId}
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
            queryClient.invalidateQueries({ queryKey: ['violation-review-queue'] }).catch(() => {});
          }}
        />
      </div>

    </div>
  );
};

export default ViolationResolverPage;
