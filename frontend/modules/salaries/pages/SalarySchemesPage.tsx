import { SchemeContractSummary } from '@modules/salaries/components/schemes/SchemeContractSummary';
import { useTranslation } from 'react-i18next';
import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Edit, Archive, ArchiveRestore, X, Loader2, Link2, Settings, Calendar, Package, Target, TriangleAlert, FolderArchive, Eye } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@shared/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { Label } from '@shared/components/ui/label';
import { useToast } from '@shared/hooks/use-toast';
import { usePermissions } from '@shared/hooks/usePermissions';
import { format } from 'date-fns';
import { appService } from '@services/appService';
import { salarySchemeService } from '@services/salarySchemeService';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { settingsQueryKeys } from '@shared/lib/queryKeys/settings';
import { defaultQueryRetry } from '@shared/lib/query';
import { getErrorMessage } from '@services/serviceError';
import { payrollChangedForAllMonths } from '@modules/salaries/lib/payrollFreshness';

import {
  Tier,
  Scheme,
  Snapshot,
  AppItem,
  SalarySchemeTierRow,
  TierType
} from '@modules/salaries/types/scheme.ui.types';
import {
  SchemeSnapshotPinPanel,
  buildMonthsOfYear,
  clampSnapshotYear,
  monthLabel,
} from '@modules/salaries/components/schemes/SchemeSnapshotPinPanel';
import { SchemeFormModal } from '@modules/salaries/components/schemes/SchemeFormModal';
import { Skeleton } from '@shared/components/ui/skeleton';
import { partitionSalarySchemes, salarySchemeUsage } from '@modules/salaries/lib/salarySchemeArchive';
import { ArchivedSchemePreviewDialog } from '@modules/salaries/components/schemes/ArchivedSchemePreviewDialog';
import { DestructiveConfirmDialog } from '@shared/components/DestructiveConfirmDialog';
import type { TFunction } from 'i18next';

const currentMonth = format(new Date(), 'yyyy-MM');

function getAppAssignmentLabel(schemeId: string | null | undefined, assignSchemeId: string, tr: (key: string) => string) {
  if (schemeId === assignSchemeId) return tr('pageUiCurrentlyLinked');
  if (schemeId) return tr('pageUiLinkedElsewhere');
  return '';
}

type PendingSchemeRemoval =
  | { kind: 'unpin'; schemeId: string; monthYear: string }
  | { kind: 'unlink'; appId: string; appName: string; pinnedMonths: string[] };

function formatSnapshotMonth(monthYear: string, language: string | undefined) {
  return language === 'en'
    ? new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date(`${monthYear}-01T12:00:00`))
    : monthLabel(monthYear);
}

/** Copy for the shared removal confirmation (snapshot unpin or platform unlink). */
function removalDialogCopy(
  removal: PendingSchemeRemoval | null,
  tr: TFunction,
  language: string | undefined,
) {
  if (removal?.kind === 'unlink') {
    const pinnedWarning = removal.pinnedMonths.length > 0
      ? ` ${tr('confirmUnlinkAppPinnedWarning', {
        months: removal.pinnedMonths.map((m) => formatSnapshotMonth(m, language)).join('، '),
      })}`
      : '';
    return {
      title: tr('confirmUnlinkAppTitle'),
      description: tr('confirmUnlinkAppDescription', { name: removal.appName }) + pinnedWarning,
      confirmLabel: tr('confirmUnlinkAppAction'),
      pendingLabel: tr('unlinkingApp'),
    };
  }
  return {
    title: tr('confirmSnapshotUnpinTitle'),
    description: tr('confirmSnapshotUnpinDescription', { month: removal ? formatSnapshotMonth(removal.monthYear, language) : '' }),
    confirmLabel: tr('confirmSnapshotUnpinAction'),
    pendingLabel: tr('unpinningSnapshot'),
  };
}

const SalarySchemes = () => {
  const { t: tr, i18n } = useTranslation();
  const { toast } = useToast();
  const { enabled, userId } = useAuthQueryGate();
  const { permissions: perms } = usePermissions('salary_schemes');
  const uid = authQueryUserId(userId);
  const queryClient = useQueryClient();
  const [schemes, setSchemes] = useState<Scheme[]>([]);
  const [tiers, setTiers] = useState<Record<string, Tier[]>>({});
  const [snapshots, setSnapshots] = useState<Record<string, Snapshot[]>>({});
  const [apps, setApps] = useState<AppItem[]>([]);
  const {
    data: schemeData,
    isLoading: loading,
    error: schemeDataError,
    refetch: refetchSchemeData,
  } = useQuery({
    queryKey: settingsQueryKeys.salarySchemes(uid),
    enabled,
    queryFn: async () => {
      const [sData, tData, snData, aData] = await Promise.all([
        salarySchemeService.getSchemes(),
        salarySchemeService.getTiers(),
        salarySchemeService.getSnapshots(),
        appService.getActiveWithScheme(),
      ]);

      const tiersMap: Record<string, Tier[]> = {};
      for (const t of (tData || []) as SalarySchemeTierRow[]) {
        if (!tiersMap[t.scheme_id]) tiersMap[t.scheme_id] = [];
        tiersMap[t.scheme_id].push({
          from: t.from_orders,
          to: t.to_orders ?? 9999,
          pricePerOrder: t.price_per_order,
          tierType: (t.tier_type as TierType) || 'total_multiplier',
          incrementalThreshold: t.incremental_threshold ?? undefined,
          incrementalPrice: t.incremental_price ?? undefined,
        });
      }

      const snapshotsMap: Record<string, Snapshot[]> = {};
      for (const s of (snData || []) as { scheme_id: string; month_year: string }[]) {
        if (!snapshotsMap[s.scheme_id]) snapshotsMap[s.scheme_id] = [];
        snapshotsMap[s.scheme_id].push({ month_year: s.month_year });
      }

      return {
        schemes: (sData || []) as Scheme[],
        apps: (aData || []),
        tiersMap,
        snapshotsMap,
      };
    },
    retry: defaultQueryRetry,
    staleTime: 5 * 60_000,
  });
  const [snapshotLoading, setSnapshotLoading] = useState<string | null>(null);
  /** سنة عرض شبكة الأشهر لكل سكيمة */
  const [snapshotYearByScheme, setSnapshotYearByScheme] = useState<Record<string, number>>({});
  /** أشهر محددة للتثبيت (غير المثبتة بعد) ضمن السنة المعروضة */
  const [pinSelectionByScheme, setPinSelectionByScheme] = useState<Record<string, string[]>>({});

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Scheme | null>(null);
  const [editingTiers, setEditingTiers] = useState<Tier[]>([]);

  // Assign scheme to app modal
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assignSchemeId, setAssignSchemeId] = useState('');
  const [assignAppId, setAssignAppId] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [schemeView, setSchemeView] = useState<'active' | 'archived'>('active');
  const [previewScheme, setPreviewScheme] = useState<Scheme | null>(null);
  const [pendingRemoval, setPendingRemoval] = useState<PendingSchemeRemoval | null>(null);
  const [removing, setRemoving] = useState(false);

  // Local state mirrors React Query data — kept intentionally because handleArchive,
  // handleSnapshot, handleUnpinSnapshot, and handleUnassignApp perform optimistic local
  // updates (e.g., setSchemes, setSnapshots) before the server round-trip completes.
  useEffect(() => {
    if (!schemeData) return;
    setSchemes(schemeData.schemes);
    setApps(schemeData.apps);
    setTiers(schemeData.tiersMap);
    setSnapshots(schemeData.snapshotsMap);
  }, [schemeData]);

  useEffect(() => {
    if (!schemeDataError) return;
    const message = getErrorMessage(schemeDataError, tr('pageUiSchemesLoadError'));
    toast({ title: tr('pageUiLoadError'), description: message, variant: 'destructive' });
  }, [schemeDataError, toast, tr]);

  const invalidateRelatedQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: settingsQueryKeys.salarySchemes(uid) }),
      payrollChangedForAllMonths(queryClient, uid),
      queryClient.invalidateQueries({ queryKey: ['apps'] }),
    ]);
  };

  const getAssignedApps = (schemeId: string) => apps.filter(a => a.scheme_id === schemeId);

  const openAdd = () => {
    setEditing(null);
    setEditingTiers([]);
    setShowModal(true);
  };

  const openEdit = (s: Scheme) => {
    setEditing(s);
    const rawTiers = tiers[s.id] || [];
    setEditingTiers(
      rawTiers.length
        ? rawTiers.map((t) => ({
            from: t.from ?? 1,
            to: t.to ?? 500,
            pricePerOrder: t.pricePerOrder ?? 5,
            tierType: (t.tierType ?? 'total_multiplier'),
            incrementalThreshold: t.incrementalThreshold,
            incrementalPrice: t.incrementalPrice,
          }))
        : []
    );
    setShowModal(true);
  };

  const openAssign = (schemeId: string) => {
    setAssignSchemeId(schemeId);
    setAssignAppId('');
    setShowAssignModal(true);
  };

  const handleFormSuccess = async () => {
    setShowModal(false);
    await invalidateRelatedQueries();
    refetchSchemeData().catch(() => {});
  };

  const handleAssign = async () => {
    if (!assignAppId) { toast({ title: tr('pageUiError'), description: tr('pageUiSelectPlatformFirst'), variant: 'destructive' }); return; }
    setAssigning(true);
    try {
      await appService.assignScheme(assignAppId, assignSchemeId);
      toast({ title: tr('pageUiLinked'), description: tr('pageUiSchemeLinked') });
      setShowAssignModal(false);
      await invalidateRelatedQueries();
      refetchSchemeData().catch(() => {});
    } catch (err: unknown) {
      const message = getErrorMessage(err, tr('pageUiUnexpectedError'));
      toast({ title: tr('pageUiError'), description: message, variant: 'destructive' });
    }
    setAssigning(false);
  };

  const handleUnassignApp = async (appId: string) => {
    try {
      await appService.assignScheme(appId, null);
      toast({ title: tr('pageUiUnlinked') });
      await invalidateRelatedQueries();
      refetchSchemeData().catch(() => {});
    } catch (err: unknown) {
      const message = getErrorMessage(err, tr('pageUiUnexpectedError'));
      toast({ title: tr('pageUiError'), description: message, variant: 'destructive' });
    }
  };

  /** Why a scheme cannot be archived yet — the platforms and pinned months still using
   *  it — or null when nothing does. */
  const schemeInUseReason = (id: string) => {
    const usage = salarySchemeUsage(id, apps, snapshots[id]);
    if (!usage.inUse) return null;
    const monthNames = usage.months.map((m) => formatSnapshotMonth(m, i18n.resolvedLanguage)).join('، ');
    return [
      usage.appNames.length > 0 ? tr('pageUiSchemeInUseApps', { apps: usage.appNames.join('، ') }) : null,
      usage.months.length > 0 ? tr('pageUiSchemeInUseMonths', { months: monthNames }) : null,
      tr('pageUiSchemeInUseHint'),
    ].filter(Boolean).join(' ');
  };

  const statusChangedToast = (status: 'archived' | 'active') => (status === 'archived'
    ? { title: tr('pageUiSchemeArchived'), description: tr('pageUiArchiveRestoreHint') }
    : { title: tr('pageUiSchemeRestored'), description: tr('pageUiSchemeRestoredHint') });

  const handleArchive = async (id: string, currentStatus: string) => {
    const newStatus = currentStatus === 'active' ? 'archived' : 'active';
    const inUseReason = newStatus === 'archived' ? schemeInUseReason(id) : null;
    if (inUseReason) {
      toast({ title: tr('pageUiSchemeInUseTitle'), description: inUseReason, variant: 'destructive' });
      return;
    }
    try {
      await salarySchemeService.updateSchemeStatus(id, newStatus);
      setSchemes(prev => prev.map(s => s.id === id ? { ...s, status: newStatus } : s));
      toast(statusChangedToast(newStatus));
      await invalidateRelatedQueries();
    } catch (err: unknown) {
      const message = getErrorMessage(err, tr('pageUiUnexpectedError'));
      toast({ title: tr('pageUiError'), description: message, variant: 'destructive' });
    }
  };

  const handleSnapshot = async (schemeId: string, monthsToPin?: string[]) => {
    setSnapshotLoading(schemeId);
    try {
      const schemeTiers = tiers[schemeId] || [];
      const months = monthsToPin && monthsToPin.length > 0 ? monthsToPin : [currentMonth];
      // Convert tiers to a JSON-safe structure to avoid unsafe `as unknown as Json` double cast
      const tiersJson = structuredClone(schemeTiers);
      await Promise.all(
        months.map((m) => salarySchemeService.upsertSnapshot(schemeId, m, tiersJson)),
      );
      toast({ title: tr('pageUiPinned'), description: tr('pageUiSchemePinnedMonths', { months: months.length }) });
      setSnapshots(prev => ({
        ...prev,
        [schemeId]: [
          ...(prev[schemeId] || []).filter(s => !months.includes(s.month_year)),
          ...months.map((m) => ({ month_year: m })),
        ],
      }));
      setPinSelectionByScheme(prev => ({
        ...prev,
        [schemeId]: (prev[schemeId] || []).filter(m => !months.includes(m)),
      }));
      await invalidateRelatedQueries();
    } catch (err: unknown) {
      const message = getErrorMessage(err, tr('pageUiUnexpectedError'));
      toast({ title: tr('pageUiError'), description: message, variant: 'destructive' });
    } finally {
      setSnapshotLoading(null);
    }
  };

  const handleUnpinSnapshot = async (schemeId: string, monthYear: string) => {
    setSnapshotLoading(schemeId);
    try {
      await salarySchemeService.deleteSnapshot(schemeId, monthYear);
      setSnapshots(prev => ({
        ...prev,
        [schemeId]: (prev[schemeId] || []).filter(s => s.month_year !== monthYear),
      }));
      toast({ title: tr('pageUiUnpinned'), description: monthLabel(monthYear) });
      await invalidateRelatedQueries();
    } catch (err: unknown) {
      const message = getErrorMessage(err, tr('pageUiUnexpectedError'));
      toast({ title: tr('pageUiError'), description: message, variant: 'destructive' });
    }
    setSnapshotLoading(null);
  };

  const confirmPendingRemoval = async () => {
    if (!pendingRemoval || removing) return;
    setRemoving(true);
    try {
      if (pendingRemoval.kind === 'unpin') await handleUnpinSnapshot(pendingRemoval.schemeId, pendingRemoval.monthYear);
      else await handleUnassignApp(pendingRemoval.appId);
    } finally {
      setRemoving(false);
      setPendingRemoval(null);
    }
  };

  const removalCopy = removalDialogCopy(pendingRemoval, tr, i18n.resolvedLanguage);

  const togglePinMonthSelect = (schemeId: string, monthYear: string) => {
    setPinSelectionByScheme(prev => {
      const cur = prev[schemeId] || [];
      const next = cur.includes(monthYear) ? cur.filter(m => m !== monthYear) : [...cur, monthYear];
      return { ...prev, [schemeId]: next };
    });
  };

  const setSchemeSnapshotYear = (schemeId: string, year: number) => {
    setSnapshotYearByScheme(prev => ({ ...prev, [schemeId]: year }));
    setPinSelectionByScheme(prev => {
      const next = { ...prev };
      Reflect.deleteProperty(next, schemeId);
      return next;
    });
  };

  const availableApps = (schemeId: string) => apps.filter(a => !a.scheme_id || a.scheme_id === schemeId);
  const partitionedSchemes = partitionSalarySchemes(schemes);
  const visibleSchemes = schemeView === 'active' ? partitionedSchemes.active : partitionedSchemes.archived;

  const renderTierDescription = (t: Tier) => {
    if (t.tierType === 'fixed_amount') {
      return <span className="ms-auto font-semibold text-primary">{tr('pageUiTierFixed', { amount: t.pricePerOrder })}</span>;
    }
    if (t.tierType === 'base_plus_incremental') {
      return (
        <span className="ms-auto font-semibold text-primary">
          {tr('pageUiTierIncremental', { amount: t.pricePerOrder, threshold: t.incrementalThreshold ?? t.from, price: t.incrementalPrice ?? 0 })}
        </span>
      );
    }
    if (t.tierType === 'per_order_band') {
      return <span className="ms-auto font-semibold text-primary">{tr('pageUiTierAllOrders', { price: t.pricePerOrder })}</span>;
    }
    return <span className="ms-auto font-semibold text-primary">{tr('pageUiTierOrders', { price: t.pricePerOrder })}</span>;
  };

  return (
    <div className="ds-page-stack">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">{tr('pageUiSalarySchemes')}</h2>
          <p className="text-xs text-muted-foreground mt-1">{tr('pageUiSchemesDescription')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1" role="tablist" aria-label={tr('pageUiSchemeView')}>
            <Button type="button" variant="ghost" role="tab" aria-selected={schemeView === 'active'} onClick={() => setSchemeView('active')} className={schemeView === 'active' ? 'bg-card shadow-sm' : 'text-muted-foreground'}>
              {tr('pageUiActiveTab')}{partitionedSchemes.active.length})
            </Button>
            <Button type="button" variant="ghost" role="tab" aria-selected={schemeView === 'archived'} onClick={() => setSchemeView('archived')} className={`gap-1.5 ${schemeView === 'archived' ? 'bg-card shadow-sm' : 'text-muted-foreground'}`}>
              <FolderArchive size={15} aria-hidden /> {tr('pageUiArchiveTab')}{partitionedSchemes.archived.length})
            </Button>
          </div>
          {perms.can_edit && schemeView === 'active' && (
            <Button className="gap-2" onClick={openAdd}><Plus size={16} /> {tr('pageUiAddScheme')}</Button>
          )}
        </div>
      </div>

      {loading && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[1,2,3,4].map(i => <Skeleton key={`scheme-card-skeleton-${i}`}  className="bg-card border border-border/50 p-5 h-48 rounded-2xl" />)}
        </div>
      )}
      {!loading && Boolean(schemeDataError) && (
        <div className="bg-card border border-destructive/30 p-8 text-center rounded-2xl">
          <Settings size={40} className="mx-auto text-destructive mb-3" />
          <p className="text-destructive font-medium">{tr('pageUiDataLoadError')}</p>
          <p className="text-muted-foreground text-sm mt-1">
            {getErrorMessage(schemeDataError, tr('pageUiSchemesUnexpectedError'))}
          </p>
          <Button variant="outline" className="mt-4" onClick={() => refetchSchemeData()}>
            {tr('pageUiRetry')}
          </Button>
        </div>
      )}
      {!loading && !schemeDataError && visibleSchemes.length === 0 && (
        <div className="bg-card border border-dashed border-border p-16 text-center rounded-2xl">
          {schemeView === 'archived' ? <FolderArchive size={40} className="mx-auto text-muted-foreground mb-3" /> : <Settings size={40} className="mx-auto text-muted-foreground mb-3" />}
          <p className="text-muted-foreground">
            {schemeView === 'archived'
              ? tr('pageUiEmptyArchive')
              : (perms.can_edit ? tr('pageUiNoActiveSchemes') : tr('pageUiNoSchemes'))}
          </p>
        </div>
      )}
      {!loading && !schemeDataError && visibleSchemes.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {visibleSchemes.map(s => {
            const assignedApps = getAssignedApps(s.id);
            const isFixed = s.scheme_type === 'fixed_monthly';
            const contractRule = s.contract_rule;
            let contractLabel: string | null = null;
            if (s.scheme_type === 'target_salary') contractLabel = tr('formUiPayrollTarget');
            else if (s.scheme_type === 'revenue_share') contractLabel = tr('formUiPayrollRevenueShare');
            else if (s.scheme_type === 'hours_target') contractLabel = tr('formUiPayrollHoursTarget');
            const snapYear = clampSnapshotYear(snapshotYearByScheme[s.id] ?? new Date().getFullYear());
            const pinSel = pinSelectionByScheme[s.id] || [];
            if (schemeView === 'archived') {
              return (
                <article key={s.id} className="rounded-xl border border-border/60 bg-card p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-foreground">{s.name}</h3>
                        <span className="badge-warning">{tr('pageUiArchived')}</span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {contractLabel ?? (isFixed ? tr('pageUiFixedMonthly') : tr('pageUiSchemeTierCount', { tiers: (tiers[s.id] || []).length }))} · {assignedApps.length} {tr('pageUiLinkedPlatformsCount')}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" variant="ghost" className="gap-2" onClick={() => setPreviewScheme(s)}>
                        <Eye size={16} aria-hidden /> {tr('pageUiPreviewScheme')}
                      </Button>
                      {perms.can_edit && (
                        <Button type="button" variant="outline" className="gap-2" onClick={() => handleArchive(s.id, s.status)}>
                          <ArchiveRestore size={16} aria-hidden /> {tr('pageUiRestoreScheme')}
                        </Button>
                      )}
                    </div>
                  </div>
                </article>
              );
            }
            return (
              <div key={s.id} className="bg-card rounded-xl border border-border/50 shadow-card p-5">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="font-semibold text-foreground">{s.name}</h3>
                    <span className={`flex w-fit items-center gap-1 text-xs px-2 py-0.5 rounded-full ${isFixed ? 'bg-accent text-accent-foreground' : 'bg-primary/10 text-primary'}`}>
                      {isFixed ? <Calendar size={11} aria-hidden /> : <Package size={11} aria-hidden />}
                      {contractLabel ?? (isFixed ? tr('pageUiFixedMonthly') : tr('pageUiPerOrder'))}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="badge-success">{tr('pageUiActiveFeminine')}</span>
                    {perms.can_edit && (
                      <>
                        <Button variant="ghost" type="button" aria-label={tr('pageUiEdit')} onClick={() => openEdit(s)} className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground transition-colors"><Edit size={14} /></Button>
                        <Button variant="ghost" type="button" aria-label={tr('pageUiArchiveSchemeName', { name: s.name })} onClick={() => handleArchive(s.id, s.status)} className="gap-1.5 rounded-lg px-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground" title={tr('pageUiMoveToArchive')}>
                          <Archive size={14} aria-hidden /> <span className="text-xs">{tr('pageUiArchive')}</span>
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {/* Assigned Apps */}
                <div className="mb-3">
                  <div className="flex items-center justify-between mb-1.5">
                    <p className="text-xs font-medium text-muted-foreground">{tr('pageUiLinkedPlatforms')}</p>
                    {perms.can_edit && (
                      <Button variant="ghost" type="button" onClick={() => openAssign(s.id)} className="text-xs text-primary hover:underline flex items-center gap-1">
                        <Link2 size={11} /> {tr('pageUiLinkPlatform')}
                      </Button>
                    )}
                  </div>
                  {assignedApps.length === 0 ? (
                    <p className="flex items-center gap-1.5 text-xs text-warning bg-warning/10 rounded-lg px-3 py-1.5">
                      <TriangleAlert size={12} className="flex-shrink-0" aria-hidden /> {tr('pageUiNoPlatformSalaryWarning')}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {assignedApps.map(a => (
                        <span key={a.id} className="inline-flex items-center gap-1 text-xs bg-primary/10 text-primary rounded-full px-2.5 py-1">
                          {a.name}
                          {perms.can_edit && (
                            <Button variant="ghost" type="button" aria-label={tr('pageUiRemoveApp')} onClick={() => setPendingRemoval({ kind: 'unlink', appId: a.id, appName: a.name, pinnedMonths: salarySchemeUsage(s.id, apps, snapshots[s.id]).months })} className="hover:text-destructive me-0.5"><X size={10} /></Button>
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Fixed Monthly */}
                {contractRule ? (
                  <SchemeContractSummary rule={contractRule} targetOrders={s.target_orders} schemeType={s.scheme_type} />
                ) : isFixed ? (
                  <div className="bg-accent rounded-lg px-3 py-2 text-sm mb-3">
                    <span className="inline-flex items-center gap-1 text-accent-foreground font-medium"><Calendar size={12} aria-hidden /> {tr('pageUiFullMonthlySalary')}</span>
                    <span className="font-bold ms-2">{(s.monthly_amount || 0).toLocaleString('en-US')} {tr('pageUiSar')}</span>
                    <p className="text-xs text-muted-foreground mt-0.5">{tr('pageUiMonthlyFormula')}</p>
                  </div>
                ) : (
                  <>
                    {/* Tiers */}
                    <div className="space-y-1.5 mb-3">
                      <p className="text-xs font-medium text-muted-foreground">{tr('pageUiTiers')}</p>
                      {(tiers[s.id] || []).filter((tier): tier is Tier => Boolean(tier)).map((t) => (
                        <div key={`${s.id}-tier-${t.tierType}-${t.from}-${t.to}`} className="flex items-center gap-2 text-sm bg-muted/50 rounded-lg px-3 py-1.5">
                          <span className="text-xs bg-muted rounded px-1.5 py-0.5 text-muted-foreground">{tr(({ total_multiplier: 'pageUiTierTotalMultiplier', per_order_band: 'pageUiTierPerOrderBand', fixed_amount: 'pageUiTierFixedAmount', base_plus_incremental: 'pageUiTierBaseIncremental' })[t.tierType])}</span>
                          <span className="text-muted-foreground">{tr('pageUiTierRange', { from: t.from, to: t.to >= 9999 ? '∞' : t.to })}</span>
                          {renderTierDescription(t)}
                        </div>
                      ))}
                    </div>

                    {s.target_bonus && s.target_orders && (
                      <div className="bg-success/10 rounded-lg px-3 py-2 text-sm mb-3">
                        <span className="inline-flex items-center gap-1 text-success font-medium"><Target size={12} aria-hidden /> Target Bonus:</span> {tr('pageUiTargetBonus', { orders: s.target_orders, bonus: s.target_bonus })}
                      </div>
                    )}
                  </>
                )}

                {/* Snapshot section — شبكة أشهر أفقية + سنة + تثبيت / إلغاء تثبيت */}
                {((!isFixed && !contractRule) || (snapshots[s.id]?.length ?? 0) > 0) && (
                  <SchemeSnapshotPinPanel
                    year={snapYear}
                    onYearChange={(y) => setSchemeSnapshotYear(s.id, y)}
                    yearMonths={buildMonthsOfYear(snapYear)}
                    selectedMonths={pinSel}
                    pinnedMonthYears={(snapshots[s.id] || []).map((sn) => sn.month_year)}
                    snapshotBusy={snapshotLoading === s.id}
                    onMonthActivate={(my, pinned) => {
                      if (pinned) setPendingRemoval({ kind: 'unpin', schemeId: s.id, monthYear: my });
                      else togglePinMonthSelect(s.id, my);
                    }}
                    onPinSelected={() => void handleSnapshot(s.id, pinSel)}
                    onClearSelection={() =>
                      setPinSelectionByScheme((prev) => {
                        const next = { ...prev };
                        Reflect.deleteProperty(next, s.id);
                        return next;
                      })
                    }
                    totalPinnedLabelCount={(snapshots[s.id] || []).length}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Scheme Form Modal */}
      <SchemeFormModal
        open={showModal}
        onOpenChange={setShowModal}
        editing={editing}
        initialTiers={editingTiers}
        apps={apps}
        onSuccess={handleFormSuccess}
      />

      <ArchivedSchemePreviewDialog
        open={Boolean(previewScheme)}
        onOpenChange={(open) => { if (!open) setPreviewScheme(null); }}
        scheme={previewScheme}
        tiers={previewScheme ? (tiers[previewScheme.id] || []) : []}
        apps={previewScheme ? getAssignedApps(previewScheme.id) : []}
        snapshotCount={previewScheme ? (snapshots[previewScheme.id] || []).length : 0}
      />

      <DestructiveConfirmDialog
        open={pendingRemoval !== null}
        title={removalCopy.title}
        description={removalCopy.description}
        confirmLabel={removalCopy.confirmLabel}
        pendingLabel={removalCopy.pendingLabel}
        pending={removing}
        onOpenChange={(open) => { if (!open && !removing) setPendingRemoval(null); }}
        onConfirm={() => void confirmPendingRemoval()}
      />

      {/* Assign App Modal */}
      <Dialog open={showAssignModal} onOpenChange={setShowAssignModal}>
        <DialogContent dir={i18n.dir()} className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{tr('pageUiLinkSchemePlatform')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{tr('pageUiSelectSchemePlatformHint')}</p>
            <div className="space-y-2">
              <Label>{tr('pageUiPlatformRequired')}</Label>
              <Select value={assignAppId} onValueChange={setAssignAppId}>
                <SelectTrigger><SelectValue placeholder={tr('pageUiSelectPlatform')} /></SelectTrigger>
                <SelectContent>
                  {availableApps(assignSchemeId).map(a => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name} {getAppAssignmentLabel(a.scheme_id, assignSchemeId, tr)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setShowAssignModal(false)}>{tr('pageUiCancel')}</Button>
            <Button onClick={handleAssign} disabled={assigning || !assignAppId}>
              {assigning && <Loader2 size={14} className="animate-spin me-1" />}
              {tr('pageUiLinkThePlatform')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default SalarySchemes;
