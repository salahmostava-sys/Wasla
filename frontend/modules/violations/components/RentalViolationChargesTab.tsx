import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DestructiveConfirmDialog } from '@shared/components/DestructiveConfirmDialog';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Download, FileCheck2, Trash2, Undo2, Wallet } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Input } from '@shared/components/ui/input';
import { toast } from '@shared/components/ui/sonner';
import { violationService } from '@services/violationService';
import { downloadJsonWorkbook } from '@shared/lib/xlsx';
import { getErrorMessage } from '@services/serviceError';
import { logError } from '@shared/lib/logger';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { violationQueryKeys } from '@shared/lib/queryKeys/violations';
import {
  buildRentalChargeExportRows,
  groupChargesByLessor,
  rentalChargeTotals,
  RENTAL_CHARGE_STATUS_LABELS,
  toRentalChargeStatus,
  type RentalChargeStatus,
  type RentalViolationCharge,
} from '@modules/violations/lib/rentalCharges';
import { useTl, tl } from '@app/i18n/literals';

type Props = Readonly<{
  canEdit: boolean;
  canDelete: boolean;
}>;

const riyals = (amount: number) => tl('{{value}} ر.س', { value: amount.toLocaleString('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}) });

const statusClassName = (status: RentalChargeStatus) => {
  if (status === 'settled') return 'border-success/30 bg-success/10 text-success ';
  if (status === 'invoiced') return 'border-info/30 bg-info/10 text-info ';
  return 'border-warning/30 bg-warning/10 text-foreground ';
};

function TotalsBar({ charges }: Readonly<{ charges: RentalViolationCharge[] }>) {
  const tl = useTl();
  const totals = rentalChargeTotals(charges);
  const items = [
    { label: tl('شركات مأجرة'), value: totals.lessorCount.toLocaleString('en-US'), className: 'text-foreground' },
    { label: tl('إجمالي المخالفات'), value: totals.count.toLocaleString('en-US'), className: 'text-foreground' },
    { label: tl('مستحق على التأجير ({{outstandingCount}})', { outstandingCount: totals.outstandingCount }), value: riyals(totals.outstanding), className: 'text-destructive' },
    { label: tl('الإجمالي الكلي'), value: riyals(totals.total), className: 'text-muted-foreground' },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 border-b px-3 py-2.5 lg:grid-cols-4" aria-label={tl('إجماليات مخالفات التأجير')}>
      {items.map((item) => (
        <div key={item.label} className="rounded-lg border bg-card px-3 py-2">
          <div className={`font-mono text-lg font-bold tabular-nums ${item.className}`}>{item.value}</div>
          <div className="text-xs text-muted-foreground">{item.label}</div>
        </div>
      ))}
    </div>
  );
}

export function RentalViolationChargesTab({ canEdit, canDelete }: Props) {
  const tl = useTl();
  const queryClient = useQueryClient();
  const { userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleteIds, setDeleteIds] = useState<string[]>([]);
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);

  const chargesQuery = useQuery({
    queryKey: violationQueryKeys.rentalCharges(uid),
    queryFn: () => violationService.getRentalViolationCharges() as unknown as Promise<RentalViolationCharge[]>,
  });

  const charges = useMemo(() => chargesQuery.data ?? [], [chargesQuery.data]);
  const visibleCharges = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return charges;
    return charges.filter((charge) => [
      charge.lessor_name,
      charge.violation_number,
      charge.violation_plate_number,
      charge.violation_city,
    ].some((field) => (field ?? '').toLocaleLowerCase().includes(query)));
  }, [charges, search]);
  const groups = useMemo(() => groupChargesByLessor(visibleCharges), [visibleCharges]);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: violationQueryKeys.rentalCharges(uid) });
  };

  const toggleCharge = (chargeId: string, checked: boolean) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) next.add(chargeId); else next.delete(chargeId);
      return next;
    });
  };

  const toggleLessor = (group: { charges: RentalViolationCharge[] }, checked: boolean) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const charge of group.charges) {
        if (checked) next.add(charge.id); else next.delete(charge.id);
      }
      return next;
    });
  };

  const changeStatus = async (status: RentalChargeStatus) => {
    if (selectedIds.size === 0) return;
    setBusy(true);
    try {
      await violationService.updateRentalViolationChargeStatus([...selectedIds], status);
      setSelectedIds(new Set());
      await refresh();
      toast.success(tl('تم التحديث إلى «{{value}}»', { value: RENTAL_CHARGE_STATUS_LABELS[status] }));
    } catch (error) {
      toast.error(tl('تعذّر تحديث الحالة'), { description: getErrorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const deleteSelected = async () => {
    if (deleteIds.length === 0) return;
    setBusy(true);
    try {
      await violationService.deleteRentalViolationCharges(deleteIds);
      setSelectedIds(new Set());
      await refresh();
      toast.success(tl('تم الحذف'));
    } catch (error) {
      toast.error(tl('تعذّر الحذف'), { description: getErrorMessage(error) });
    } finally {
      setBusy(false);
      setDeleteIds([]);
    }
  };

  const exportCharges = async () => {
    try {
      const rows = buildRentalChargeExportRows(visibleCharges);
      if (rows.length === 0) {
        toast.error(tl('لا توجد بيانات للتصدير'));
        return;
      }
      await downloadJsonWorkbook(rows, {
        sheetName: 'مخالفات التأجير',
        fileName: 'مخالفات_شركات_التأجير.xlsx',
      });
    } catch (error) {
      logError('[RentalViolationCharges] export failed', error);
      toast.error(tl('فشل التصدير'), { description: getErrorMessage(error) });
    }
  };

  return (
    <section className="overflow-hidden rounded-lg border border-border/70 bg-card" aria-label={tl('مخالفات شركات التأجير')}>
      <div className="border-b p-3">
        <div>
          <h2 className="font-semibold">{tl('مخالفات شركات التأجير')}</h2>
          <p className="text-sm text-muted-foreground">
            {tl('المخالفات المحمّلة على المأجرين بدل خصمها من المناديب — مجمّعة بالشركة لمطالبتها أو خصمها من الإيجار.')}
          </p>
        </div>
      </div>

      <TotalsBar charges={visibleCharges} />

      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={tl('ابحث بالشركة أو رقم المخالفة أو اللوحة أو المدينة')}
          aria-label={tl('البحث في مخالفات التأجير')}
          className="h-9 min-w-72 flex-1"
        />
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={exportCharges} disabled={visibleCharges.length === 0}>
            <Download size={15} />{' '}{tl('تصدير')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => changeStatus('invoiced')} disabled={!canEdit || selectedIds.size === 0 || busy}>
            <FileCheck2 size={15} />{' '}{tl('تحديد كمُطالَب بها ({{size}})', { size: selectedIds.size })}
          </Button>
          <Button size="sm" onClick={() => changeStatus('settled')} disabled={!canEdit || selectedIds.size === 0 || busy}>
            <Wallet size={15} />{' '}{tl('تحصيل ({{size}})', { size: selectedIds.size })}
          </Button>
          <Button variant="outline" size="sm" onClick={() => changeStatus('due')} disabled={!canEdit || selectedIds.size === 0 || busy}>
            <Undo2 size={15} />{' '}{tl('إرجاع لمستحقة')}
          </Button>
          <Button variant="destructive" size="sm" onClick={() => setDeleteIds([...selectedIds])} disabled={!canDelete || selectedIds.size === 0 || busy}>
            <Trash2 size={15} />{' '}{tl('حذف')}
          </Button>
        </div>
      </div>

      <div className="max-h-[58vh] overflow-auto p-3">
        {groups.map((group) => {
          const allSelected = group.charges.every((charge) => selectedIds.has(charge.id));
          return (
            <div key={group.lessorName} className="mb-3 overflow-hidden rounded-lg border last:mb-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2">
                <label className="flex cursor-pointer items-center gap-2 text-sm font-bold">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={(checked) => toggleLessor(group, checked === true)}
                    aria-label={tl('تحديد كل مخالفات {{lessorName}}', { lessorName: group.lessorName })}
                  />
                  <Building2 size={15} className="text-warning " aria-hidden />
                  {group.lessorName}
                </label>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-mono font-bold tabular-nums text-destructive">
                    {tl('مستحق: {{outstanding}}', { outstanding: riyals(group.outstanding) })}
                  </span>
                  <span className="text-muted-foreground">
                    {tl('{{value}} مخالفة · محصّلة {{value2}}', { value: group.charges.length.toLocaleString('en-US'), value2: group.settledCount.toLocaleString('en-US') })}
                  </span>
                </div>
              </div>
              <table className="data-table data-table-compact w-full min-w-[900px]">
                <thead>
                  <tr>
                    <th className="w-10" aria-label={tl('تحديد')} />
                    <th>{tl('رقم المخالفة')}</th><th>{tl('التاريخ')}</th><th>{tl('المدينة')}</th>
                    <th>{tl('المبلغ')}</th><th>{tl('رقم اللوحة')}</th><th>{tl('الوصف')}</th><th>{tl('الحالة')}</th>
                  </tr>
                </thead>
                <tbody>
                  {group.charges.map((charge) => {
                    const status = toRentalChargeStatus(charge.status);
                    return (
                      <tr key={charge.id}>
                        <td>
                          <Checkbox
                            checked={selectedIds.has(charge.id)}
                            onCheckedChange={(checked) => toggleCharge(charge.id, checked === true)}
                            aria-label={tl('تحديد المخالفة {{value}}', { value: charge.violation_number ?? charge.id })}
                          />
                        </td>
                        <td className="font-mono text-xs tabular-nums">{charge.violation_number ?? '—'}</td>
                        <td className="font-mono tabular-nums">{charge.incident_date}</td>
                        <td>{charge.violation_city ?? '—'}</td>
                        <td className="font-mono font-bold tabular-nums">{riyals(Number(charge.amount) || 0)}</td>
                        <td className="font-mono tabular-nums">{charge.violation_plate_number ?? '—'}</td>
                        <td className="max-w-72 truncate text-start" title={charge.violation_description ?? ''}>
                          {charge.violation_description ?? '—'}
                        </td>
                        <td>
                          <span className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold ${statusClassName(status)}`}>
                            {RENTAL_CHARGE_STATUS_LABELS[status]}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          );
        })}

        {!chargesQuery.isLoading && groups.length === 0 && (
          <div className="p-10 text-center text-sm text-muted-foreground">
            {charges.length === 0
              ? tl('لا توجد مخالفات محمّلة على شركات التأجير. حدّد «التأجير» كمتسبب في تبويب مراجعة وإسناد ثم رحّلها.')
              : tl('لا توجد نتائج مطابقة للبحث.')}
          </div>
        )}
      </div>
      <DestructiveConfirmDialog
        open={deleteIds.length > 0}
        title={t('confirmRentalDeleteTitle')}
        description={t('confirmRentalDeleteDescription', { count: deleteIds.length })}
        confirmLabel={t('confirmDeleteAction')}
        pending={busy}
        onOpenChange={(open) => { if (!open && !busy) setDeleteIds([]); }}
        onConfirm={() => void deleteSelected()}
      />
    </section>
  );
}
