import { useState, useMemo } from 'react';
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
import { savedViolationsCountLabel } from '@modules/violations/lib/violationUtils';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';

const ViolationResolverPage = () => {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const v = useViolationTable();
  const [importOpen, setImportOpen] = useState(false);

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
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg bg-destructive/10">
          <FileWarning className="text-destructive" size={22} />
        </div>
        <div>
          <nav className="page-breadcrumb">
            <span>{t('operations')}</span>
            <span className="page-breadcrumb-sep">/</span>
            <span className="text-foreground font-medium">{t('violationQuery')}</span>
          </nav>
          <h1 className="page-title">{t('violationQuery')}</h1>
        </div>
      </div>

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
              {v.perms.can_edit && (
                <Button type="button" variant="outline" size="sm" className="h-8 text-xs gap-1" onClick={() => setImportOpen(true)}>
                  <UploadCloud size={13} aria-hidden /> {t('importViolationsFile')}
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" className="h-8 text-xs gap-1" onClick={() => v.setActiveTab('search')}>
                <ArrowRight size={13} aria-hidden /> {t('backToQuery')}
              </Button>
              <span className="text-xs text-muted-foreground">{savedViolationsCountLabel(v.violationsLoading, v.violations.length)}</span>
            </div>
          </div>

          <ViolationFilters
            savedSearch={v.savedSearch}
            setSavedSearch={v.setSavedSearch}
            savedStatusFilter={v.savedStatusFilter}
            setSavedStatusFilter={v.setSavedStatusFilter}
          />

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
            handleConvertToAdvance={v.handleConvertToAdvance}
            deletingId={v.deletingId}
            convertingId={v.convertingId}
          />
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
          onImported={() => { v.refetchViolations().catch(() => {}); }}
        />
      </div>

    </div>
  );
};

export default ViolationResolverPage;
