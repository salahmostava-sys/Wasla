import { useMemo, useState } from 'react';
import { Check, FileSearch, FileText, Paperclip, Search, ShoppingBasket, TrendingDown, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Skeleton } from '@shared/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@shared/components/ui/tabs';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import { DestructiveConfirmDialog } from '@shared/components/DestructiveConfirmDialog';
import { formatCurrency, ARABIC_LOCALE } from '@shared/lib/formatters';
import { useToast } from '@shared/hooks/use-toast';
import { usePermissions } from '@shared/hooks/usePermissions';
import { getErrorMessage } from '@services/serviceError';
import { isInvoiceConsumedByMaintenance } from '@services/maintenanceService';
import { storageService } from '@services/storageService';
import {
  useDeleteMaintenanceInvoice,
  useMaintenanceInvoices,
} from '@modules/maintenance/hooks/useMaintenanceData';
import {
  buildInvoiceComparison,
  findCheapestOffers,
  type InvoiceSnapshot,
} from '@modules/maintenance/lib/invoiceComparison';
import { useTl } from '@app/i18n/literals';

const formatDate = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString(ARABIC_LOCALE, {
  year: 'numeric', month: 'short', day: 'numeric',
});

export function InvoicesWorkspaceTab() {
  const tl = useTl();
  const invoicesQuery = useMaintenanceInvoices();
  const { toast } = useToast();
  const { t } = useTranslation();
  const { permissions } = usePermissions('maintenance');
  const deleteInvoice = useDeleteMaintenanceInvoice();
  const [archiveSearch, setArchiveSearch] = useState('');
  const [quoteSearch, setQuoteSearch] = useState('');
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<Set<string> | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InvoiceSnapshot | null>(null);

  const invoices = useMemo<InvoiceSnapshot[]>(() => (invoicesQuery.data ?? []).map((invoice) => ({
    id: invoice.id,
    invoiceNumber: invoice.invoice_number,
    invoiceDate: invoice.invoice_date,
    supplier: invoice.supplier,
    attachmentUrl: invoice.attachment_url || null,
    items: (invoice.maintenance_invoice_items ?? []).map((invoiceItem) => ({
      id: invoiceItem.id,
      name: invoiceItem.item_name,
      quantity: Number(invoiceItem.quantity),
      unitCost: Number(invoiceItem.unit_cost),
    })),
  })), [invoicesQuery.data]);

  const activeInvoiceIds = useMemo(
    () => selectedInvoiceIds ?? new Set(invoices.map((invoice) => invoice.id)),
    [invoices, selectedInvoiceIds],
  );
  const comparisonInvoices = useMemo(
    () => invoices.filter((invoice) => activeInvoiceIds.has(invoice.id)),
    [activeInvoiceIds, invoices],
  );
  const comparison = useMemo(() => buildInvoiceComparison(comparisonInvoices), [comparisonInvoices]);
  const offers = useMemo(() => findCheapestOffers(invoices, quoteSearch), [invoices, quoteSearch]);
  const archiveRows = useMemo(() => {
    const term = archiveSearch.trim().toLocaleLowerCase('ar');
    if (!term) return invoices;
    return invoices.filter((invoice) => [
      invoice.invoiceNumber,
      invoice.supplier,
      ...invoice.items.map((invoiceItem) => invoiceItem.name),
    ].join(' ').toLocaleLowerCase('ar').includes(term));
  }, [archiveSearch, invoices]);

  const openAttachment = async (invoice: InvoiceSnapshot) => {
    if (!invoice.attachmentUrl) return;
    try {
      const url = await storageService.createSignedUrl('invoice-attachments', invoice.attachmentUrl);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (error) {
      toast({ title: tl('تعذر فتح الفاتورة'), description: getErrorMessage(error), variant: 'destructive' });
    }
  };

  const confirmDelete = () => {
    if (!deleteTarget || deleteInvoice.isPending) return;
    deleteInvoice.mutate(deleteTarget.id, {
      onSuccess: () => {
        setDeleteTarget(null);
        // Drop it from the comparison selection too, so a deleted invoice cannot linger
        // in the pinned set and reappear as a phantom column.
        setSelectedInvoiceIds((current) => {
          if (!current?.has(deleteTarget.id)) return current;
          const next = new Set(current);
          next.delete(deleteTarget.id);
          return next;
        });
        toast({ title: t('deleteInvoiceSuccess') });
      },
      onError: (error) => {
        // The invoice stays on screen: the row was not deleted, and saying otherwise is
        // exactly the ghost this fixes.
        setDeleteTarget(null);
        toast({
          title: t('deleteInvoiceFailed'),
          description: isInvoiceConsumedByMaintenance(error)
            ? t('deleteInvoiceBlockedByMaintenance')
            : getErrorMessage(error),
          variant: 'destructive',
        });
      },
    });
  };

  const toggleInvoice = (invoiceId: string) => {
    const next = new Set(activeInvoiceIds);
    if (next.has(invoiceId)) next.delete(invoiceId);
    else next.add(invoiceId);
    setSelectedInvoiceIds(next);
  };

  if (invoicesQuery.isLoading) {
    return <div className="space-y-3" aria-busy="true">{[1, 2, 3].map((row) => <Skeleton key={row} className="h-24 rounded-xl" />)}</div>;
  }
  if (invoicesQuery.isError) {
    return <QueryErrorRetry error={invoicesQuery.error} onRetry={() => invoicesQuery.refetch().catch(() => {})} title={tl('تعذر تحميل الفواتير')} hint={tl('تحقق من تطبيق تحديثات قاعدة البيانات ثم أعد المحاولة.')} />;
  }

  return (
    <Tabs defaultValue="archive" className="space-y-4">
      <TabsList className="grid h-auto w-full grid-cols-1 gap-1 rounded-xl border border-border bg-muted/40 p-1 sm:grid-cols-3">
        <TabsTrigger value="archive" className="gap-2"><FileText size={15} />{' '}{tl('أرشيف الفواتير')}</TabsTrigger>
        <TabsTrigger value="compare" className="gap-2"><FileSearch size={15} />{' '}{tl('مقارنة الفواتير')}</TabsTrigger>
        <TabsTrigger value="quote" className="gap-2"><ShoppingBasket size={15} />{' '}{tl('باحث أفضل سعر')}</TabsTrigger>
      </TabsList>

      <TabsContent value="archive" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-foreground">{tl('الفواتير المسجلة')}</h2>
            <p className="text-xs text-muted-foreground">{tl('مرتبة من الأحدث إلى الأقدم مع البنود والإجمالي وصورة الفاتورة.')}</p>
          </div>
          <div className="relative w-full sm:w-80">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
            <Input aria-label={tl('بحث في الفواتير')} value={archiveSearch} onChange={(event) => setArchiveSearch(event.target.value)} placeholder={tl('رقم الفاتورة، المورد أو الصنف…')} className="ps-9" />
          </div>
        </div>
        {archiveRows.length === 0 ? (
          <EmptyState text={tl('لا توجد فواتير مطابقة للبحث.')} />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {archiveRows.map((invoice) => {
              const total = invoice.items.reduce((sum, invoiceItem) => sum + invoiceItem.quantity * invoiceItem.unitCost, 0);
              return (
                <article key={invoice.id} className="min-w-0 rounded-xl border border-border/60 bg-card p-4">
                  <div className="flex items-start justify-between gap-3 border-b border-border/50 pb-3">
                    <div className="min-w-0 break-words [overflow-wrap:anywhere]">
                      <h3 className="font-semibold text-foreground" dir="ltr">#{invoice.invoiceNumber}</h3>
                      <p className="mt-1 text-xs text-muted-foreground">{invoice.supplier} · {formatDate(invoice.invoiceDate)}</p>
                    </div>
                    <div className="shrink-0 text-end">
                      <p className="font-bold text-primary">{formatCurrency(total)}</p>
                      <p className="text-xs text-muted-foreground">{tl('{{count}} بنود', { count: invoice.items.length })}</p>
                    </div>
                  </div>
                  <div className="mt-3 space-y-2">
                    {invoice.items.map((invoiceItem) => (
                      <div key={invoiceItem.id} className="flex items-center justify-between gap-3 text-sm">
                        <span className="min-w-0 break-words [overflow-wrap:anywhere]">{invoiceItem.name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">{invoiceItem.quantity} × {formatCurrency(invoiceItem.unitCost)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {invoice.attachmentUrl && <Button type="button" variant="outline" size="sm" className="gap-2" onClick={() => void openAttachment(invoice)}><Paperclip size={14} />{' '}{tl('عرض الفاتورة')}</Button>}
                    {permissions.can_delete && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="gap-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => setDeleteTarget(invoice)}
                        disabled={deleteInvoice.isPending}
                        aria-label={`${t('deleteInvoice')} #${invoice.invoiceNumber}`}
                      >
                        <Trash2 size={14} aria-hidden /> {t('deleteInvoice')}
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </TabsContent>

      <TabsContent value="compare" className="space-y-4">
        <div>
          <h2 className="font-semibold text-foreground">{tl('حدد الفواتير المراد مقارنتها')}</h2>
          <p className="text-xs text-muted-foreground">{tl('يعرض كل صنف وأسعاره لدى الموردين، مع تمييز أقل سعر وفرق التوفير.')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {invoices.map((invoice) => {
            const selected = activeInvoiceIds.has(invoice.id);
            return (
              <Button key={invoice.id} type="button" variant="outline" size="sm" aria-pressed={selected} onClick={() => toggleInvoice(invoice.id)} className={`gap-2 ${selected ? 'border-primary bg-primary/10 text-primary hover:bg-primary/15' : 'text-muted-foreground'}`}>
                <span className={`flex size-4 items-center justify-center rounded border ${selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border'}`}>{selected && <Check size={11} />}</span>
                <span dir="ltr">#{invoice.invoiceNumber}</span>
                <span className="text-xs">{invoice.supplier}</span>
              </Button>
            );
          })}
        </div>
        {comparisonInvoices.length < 2 ? <EmptyState text={tl('اختر فاتورتين على الأقل لإجراء المقارنة.')} /> : (
          <div className="overflow-x-auto rounded-xl border border-border/60">
            <table className="data-table w-full text-sm">
              <thead><tr><th className="py-3 px-1.5 text-start">{tl('الصنف')}</th><th className="py-3 px-1.5 text-start">{tl('أقل سعر')}</th><th className="py-3 px-1.5 text-start">{tl('المؤسسة الأرخص')}</th><th className="py-3 px-1.5 text-start">{tl('كل الأسعار')}</th><th className="py-3 px-1.5 text-start">{tl('التوفير')}</th></tr></thead>
              <tbody className="divide-y divide-border/50">
                {comparison.map((row) => (
                  <tr key={row.normalizedName}>
                    <td className="py-3 px-1.5 font-medium">{row.displayName}</td>
                    <td className="py-3 px-1.5 font-bold text-success">{formatCurrency(row.cheapest.unitCost)}</td>
                    <td className="py-3 px-1.5">{row.cheapest.supplier}</td>
                    <td className="py-3 px-1.5"><div className="flex flex-wrap gap-1.5">{row.offers.map((offer, index) => <span key={offer.id} className={`rounded-md border px-2 py-1 text-xs ${index === 0 ? 'border-success/40 bg-success/10 text-success' : 'border-border bg-muted/30'}`}>{offer.supplier}: {formatCurrency(offer.unitCost)}</span>)}</div></td>
                    <td className="py-3 px-1.5 font-medium">{formatCurrency(row.savingAgainstHighest)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </TabsContent>

      <TabsContent value="quote" className="space-y-4">
        <div className="rounded-xl border border-border/60 bg-muted/20 p-4">
          <h2 className="font-semibold text-foreground">{tl('ابحث عن الصنف قبل الشراء')}</h2>
          <p className="mt-1 text-xs text-muted-foreground">{tl('اكتب اسم القطعة ليظهر أرخص سعر مسجل وباقي عروض الموردين.')}</p>
          <div className="relative mt-4 max-w-xl">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={17} />
            <Input aria-label={tl('اسم الصنف المطلوب')} value={quoteSearch} onChange={(event) => setQuoteSearch(event.target.value)} placeholder={tl('مثال: بطارية 70 أمبير أو زيت…')} className="h-11 ps-10" />
          </div>
        </div>
        {!quoteSearch.trim() ? <EmptyState text={tl('ابدأ بكتابة اسم الصنف لعرض الأسعار.')} /> : offers.length === 0 ? <EmptyState text={tl('لا توجد أسعار مسجلة لهذا الصنف.')} /> : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-success/40 bg-success/5 p-4"><p className="text-xs text-muted-foreground">{tl('أقل سعر')}</p><p className="mt-2 text-2xl font-bold font-mono tabular-nums text-success">{formatCurrency(offers[0].unitCost)}</p></div>
              <div className="rounded-xl border border-border/60 bg-card p-4"><p className="text-xs text-muted-foreground">{tl('المؤسسة الأرخص')}</p><p className="mt-2 font-bold text-foreground">{offers[0].supplier}</p></div>
              <div className="rounded-xl border border-border/60 bg-card p-4"><p className="text-xs text-muted-foreground">{tl('آخر فاتورة للسعر الأرخص')}</p><p className="mt-2 font-bold text-foreground" dir="ltr">#{offers[0].invoiceNumber}</p><p className="text-xs text-muted-foreground">{formatDate(offers[0].invoiceDate)}</p></div>
            </div>
            <div className="overflow-x-auto rounded-xl border border-border/60">
              <table className="data-table w-full text-sm"><thead><tr><th className="py-3 px-1.5 text-start">{tl('الصنف')}</th><th className="table-col-compact py-3 px-1.5 text-start">{tl('سعر الوحدة')}</th><th className="py-3 px-1.5 text-start">{tl('المؤسسة')}</th><th className="py-3 px-1.5 text-start">{tl('الفاتورة')}</th><th className="table-col-compact py-3 px-1.5 text-start">{tl('التاريخ')}</th></tr></thead><tbody className="divide-y divide-border/50">{offers.map((offer, index) => <tr key={offer.id} className={index === 0 ? 'bg-success/5' : ''}><td className="py-3 px-1.5 font-medium">{offer.name}</td><td className={`p-3 font-bold ${index === 0 ? 'text-success' : ''}`}>{formatCurrency(offer.unitCost)}</td><td className="py-3 px-1.5">{offer.supplier}</td><td className="py-3 px-1.5" dir="ltr">#{offer.invoiceNumber}</td><td className="py-3 px-1.5">{formatDate(offer.invoiceDate)}</td></tr>)}</tbody></table>
            </div>
          </>
        )}
      </TabsContent>

      <DestructiveConfirmDialog
        open={deleteTarget !== null}
        title={t('deleteInvoiceTitle')}
        description={t('deleteInvoiceDescription')}
        confirmLabel={t('deleteInvoice')}
        pending={deleteInvoice.isPending}
        onOpenChange={(open) => { if (!open && !deleteInvoice.isPending) setDeleteTarget(null); }}
        onConfirm={confirmDelete}
      />
    </Tabs>
  );
}

function EmptyState({ text }: Readonly<{ text: string }>) {
  return <div className="rounded-xl border border-dashed border-border bg-muted/10 py-12 text-center"><TrendingDown className="mx-auto mb-3 size-9 text-muted-foreground/50" /><p className="text-sm font-medium text-muted-foreground">{text}</p></div>;
}
