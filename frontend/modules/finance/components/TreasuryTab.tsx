import { formatCurrency } from '@shared/lib/formatters';

import React, { useState, useMemo } from 'react';
import { format, subDays } from 'date-fns';
import { useTreasury } from '../hooks/useTreasury';
import type { TreasuryTransaction, TreasuryTransactionType } from '../types/treasury';
import { Button } from '@shared/components/ui/button';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@shared/components/ui/alert-dialog';
import { Landmark, Wallet, Banknote, ArrowUpRight, ArrowDownRight, Trash2, Loader2, TrendingUp, SlidersHorizontal } from 'lucide-react';
import { toast } from '@shared/components/ui/sonner';
import { storageService } from '@services/storageService';
import {
  createEmptyTransactionForm,
  TreasuryAddTransactionForm,
  type TreasuryTransactionForm,
} from './TreasuryAddTransactionForm';
import { TreasuryEditTransactionRow } from './TreasuryEditTransactionRow';
import {
  EMPTY_TREASURY_LEDGER_FILTERS,
  TreasuryLedgerFilters,
  type TreasuryLedgerFilterValues,
} from './TreasuryLedgerFilters';
import { TreasuryLedgerTable } from './TreasuryLedgerTable';
import { DateRangeField } from '@shared/components/DateRangeField';
import { tl, useTl } from '@app/i18n/literals';

function treasuryTxTypeLabel(type: TreasuryTransactionType): string {
  if (type === 'income') return tl('إيراد');
  if (type === 'expense') return tl('مصروف');
  return tl('تحويل');
}

function treasuryTxTypeColorClass(type: TreasuryTransactionType): string {
  if (type === 'income') return 'text-success';
  if (type === 'expense') return 'text-destructive';
  return 'text-primary';
}

export function TreasuryTab() {
  const tl = useTl();
  const [from, setFrom] = useState(format(subDays(new Date(), 30), 'yyyy-MM-dd'));
  const [to, setTo] = useState(format(new Date(), 'yyyy-MM-dd'));

  const {
    accounts, apps, categories, balances, transactions,
    createTransaction, isCreatingTransaction,
    deleteTransaction, isDeletingTransaction,
    updateTransaction, isUpdatingTransaction,
  } = useTreasury(from, to);

  // ── Add Form State ─────────────────────────────────────────────
  const [isAddingRow, setIsAddingRow] = useState(false);
  const [addForm, setAddForm] = useState<TreasuryTransactionForm>(createEmptyTransactionForm);
  const [file, setFile] = useState<File | null>(null);

  // ── Edit State ─────────────────────────────────────────────────
  const [deleteTarget, setDeleteTarget] = useState<TreasuryTransaction | null>(null);
  const [editTarget, setEditTarget] = useState<TreasuryTransaction | null>(null);
  const [editForm, setEditForm] = useState<TreasuryTransactionForm>(createEmptyTransactionForm);

  // ── Column Filters ─────────────────────────────────────────────
  const [ledgerFilters, setLedgerFilters] = useState<TreasuryLedgerFilterValues>(EMPTY_TREASURY_LEDGER_FILTERS);
  const [showFilters, setShowFilters] = useState(false);

  const activeFilterCount = Object.values(ledgerFilters).filter(Boolean).length;

  // ── Filtered Transactions ──────────────────────────────────────
  const filtered = useMemo(() => {
    return transactions.filter(t => {
      if (ledgerFilters.type && t.type !== ledgerFilters.type) return false;
      if (ledgerFilters.accountId && t.account_id !== ledgerFilters.accountId) return false;
      if (ledgerFilters.categoryId && t.category_id !== ledgerFilters.categoryId) return false;
      if (ledgerFilters.description && !t.description?.toLowerCase().includes(ledgerFilters.description.toLowerCase())) return false;
      return true;
    });
  }, [transactions, ledgerFilters]);

  // ── Handlers ───────────────────────────────────────────────────
  const handleOpenEdit = (t: TreasuryTransaction) => {
    setEditTarget(t);
    setEditForm({
      type: t.type,
      accountId: t.account_id,
      categoryId: t.category_id || '',
      transferToId: t.transfer_to_account_id || '',
      appId: t.app_id || '',
      amount: t.amount.toString(),
      description: t.description || '',
      date: t.transaction_date,
    });
  };

  const handleConfirmEdit = async () => {
    if (!editTarget) return;
    if (!editForm.accountId || !editForm.amount || Number(editForm.amount) <= 0) return;
    if (editForm.type !== 'transfer' && !editForm.categoryId) return;
    if (editForm.type === 'transfer' && (!editForm.transferToId || editForm.accountId === editForm.transferToId)) return;
    try {
      await updateTransaction({
        id: editTarget.id,
        input: {
          type: editForm.type,
          account_id: editForm.accountId,
          category_id: editForm.type === 'transfer' ? null : editForm.categoryId,
          transfer_to_account_id: editForm.type === 'transfer' ? editForm.transferToId : null,
          app_id: editForm.appId || null,
          amount: Number(editForm.amount),
          description: editForm.description || null,
          transaction_date: editForm.date,
        }
      });
      toast.success(tl('تم تعديل القيد بنجاح'));
      setEditTarget(null);
    } catch {
      toast.error(tl('فشل في تعديل القيد'));
    }
  };

  const handleAddTransaction = async () => {
    if (!addForm.accountId || !addForm.amount || Number(addForm.amount) <= 0) return;
    if (addForm.type !== 'transfer' && !addForm.categoryId) return;
    if (addForm.type === 'transfer' && (!addForm.transferToId || addForm.accountId === addForm.transferToId)) return;
    try {
      let attachment_url = null;
      if (file) {
        const ext = file.name.split('.').pop();
        const fileName = `treasury-${Date.now()}.${ext}`;
        attachment_url = await storageService.uploadFile('advance-attachments', fileName, file);
      }
      await createTransaction({
        type: addForm.type,
        account_id: addForm.accountId,
        category_id: addForm.type === 'transfer' ? null : addForm.categoryId,
        transfer_to_account_id: addForm.type === 'transfer' ? addForm.transferToId : null,
        app_id: addForm.appId || null,
        amount: Number(addForm.amount),
        description: addForm.description || null,
        attachment_url,
        transaction_date: addForm.date,
      });
      setAddForm(createEmptyTransactionForm());
      setFile(null);
      setIsAddingRow(false);
      toast.success(tl('تم تسجيل العملية بنجاح'));
    } catch {
      toast.error(tl('فشل في تسجيل العملية'));
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteTransaction(deleteTarget);
      toast.success(tl('تم حذف القيد بنجاح'));
    } catch {
      toast.error(tl('فشل في حذف القيد'));
    } finally {
      setDeleteTarget(null);
    }
  };

  const getAccountIcon = (t: string) => {
    if (t === 'bank') return <Landmark size={20} className="text-primary" />;
    if (t === 'custody') return <Wallet size={20} className="text-primary" />;
    return <Banknote size={20} className="text-success" />;
  };

  // ── App Revenues ───────────────────────────────────────────────
  const appRevenues = useMemo(() => {
    const sums: Record<string, number> = {};
    transactions.forEach(t => {
      if (t.type === 'income' && t.app_id) {
        sums[t.app_id] = (sums[t.app_id] || 0) + t.amount;
      }
    });
    return Object.entries(sums).map(([id, amt]) => {
      const app = apps.find(a => a.id === id);
      return { id, name: app?.name || tl('منصة غير معروفة'), amount: amt };
    }).sort((a, b) => b.amount - a.amount);
  }, [transactions, apps, tl]);

  // ── Edit Row Renderer ──────────────────────────────────────────
  const renderEditRow = (transaction: TreasuryTransaction) => (
    <TreasuryEditTransactionRow
      key={transaction.id}
      form={editForm}
      accounts={accounts}
      categories={categories}
      apps={apps}
      isSubmitting={isUpdatingTransaction}
      onFormChange={setEditForm}
      onCancel={() => setEditTarget(null)}
      onSubmit={handleConfirmEdit}
    />
  );

  const viewAttachment = async (transaction: TreasuryTransaction) => {
    if (!transaction.attachment_url) return;
    try {
      const url = await storageService.createSignedUrl('advance-attachments', transaction.attachment_url);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      toast.error(tl('فشل فتح المرفق'));
    }
  };

  const downloadAttachment = async (transaction: TreasuryTransaction) => {
    if (!transaction.attachment_url) return;
    try {
      const url = await storageService.createSignedDownloadUrl('advance-attachments', transaction.attachment_url);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = transaction.attachment_url.split('/').pop() || 'download';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch {
      toast.error(tl('فشل تحميل المرفق'));
    }
  };

  return (
    <div className="space-y-6 mt-4">

      {/* ── Balances Cards ────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-4 lg:grid-cols-5 gap-4">
        {balances.map(b => (
          <div key={b.id} className="bg-card shadow-sm border border-border rounded-xl p-4 flex flex-col">
            <div className="flex items-center gap-2 mb-2 text-muted-foreground">
              {getAccountIcon(b.type)}
              <span className="text-sm font-semibold truncate">{b.name}</span>
            </div>
            <span className={`text-xl font-semibold ${b.current_balance < 0 ? 'text-destructive' : 'text-foreground'}`}>
              {formatCurrency(b.current_balance)}
            </span>
            <div className="flex justify-between mt-2 text-xs text-muted-foreground border-t border-border/50 pt-2">
              <span className="text-success flex items-center"><ArrowDownRight size={10}/> {b.total_in.toLocaleString('en-US')}</span>
              <span className="text-destructive flex items-center"><ArrowUpRight size={10}/> {b.total_out.toLocaleString('en-US')}</span>
            </div>
          </div>
        ))}
      </div>

      {/* ── App Revenues ────────────────────────────── */}
      {appRevenues.length > 0 && (
        <div className="bg-success/5 border border-success/20 rounded-xl p-4">
          <h3 className="text-sm font-bold text-success flex items-center gap-2 mb-3">
            <TrendingUp size={16} />{' '}{tl('المبالغ المحصلة من المنصات (خلال الفترة)')}
          </h3>
          <div className="flex flex-wrap gap-3">
            {appRevenues.map(ar => (
              <div key={ar.id} className="bg-background shadow-sm border border-border rounded-lg px-3 py-2 flex items-center gap-3">
                <span className="text-xs font-medium text-muted-foreground">{ar.name}</span>
                <span className="text-sm font-semibold text-success">{formatCurrency(ar.amount)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Add Transaction Modal ─────────────────────── */}
      {isAddingRow && (
        <TreasuryAddTransactionForm
          form={addForm}
          file={file}
          accounts={accounts}
          categories={categories}
          apps={apps}
          isSubmitting={isCreatingTransaction}
          onFormChange={setAddForm}
          onFileChange={setFile}
          onCancel={() => {
            setIsAddingRow(false);
            setFile(null);
            setAddForm(createEmptyTransactionForm());
          }}
          onSubmit={handleAddTransaction}
        />
      )}

      {/* ── Ledger Table ─────────────────────────────── */}
      <div className="bg-card shadow-sm border border-border rounded-xl flex flex-col">
        <div className="p-4 border-b border-border/50 flex flex-wrap items-center justify-between gap-3 bg-muted/20">
          <h3 className="font-bold flex items-center gap-2">{tl('سجل الحركة (دفتر الأستاذ)')}</h3>
          <div className="flex items-center gap-2 flex-wrap">
            {!isAddingRow && (
              <Button onClick={() => setIsAddingRow(true)} size="sm" className="h-8 gap-1">
                <span className="text-lg leading-none">+</span>{' '}{tl('تسجيل عملية')}
              </Button>
            )}
            <Button
              variant={showFilters ? 'default' : 'outline'}
              size="sm"
              className="h-8 gap-1 relative"
              onClick={() => setShowFilters(v => !v)}
            >
              <SlidersHorizontal size={13} />
              {tl('فلتر')}
              {activeFilterCount > 0 && (
                <span className="absolute -top-1.5 -start-1.5 bg-primary text-primary-foreground text-xs w-4 h-4 rounded-full flex items-center justify-center font-bold">
                  {activeFilterCount}
                </span>
              )}
            </Button>
            <DateRangeField
              from={from}
              to={to}
              onChange={(next) => { setFrom(next.from); setTo(next.to); }}
              className="w-56"
            />
          </div>
        </div>

        {/* ── Filters Panel ─────────────────────────── */}
        {showFilters ? (
          <TreasuryLedgerFilters
            filters={ledgerFilters}
            accounts={accounts}
            categories={categories}
            transactions={filtered}
            onChange={setLedgerFilters}
            onClear={() => setLedgerFilters(EMPTY_TREASURY_LEDGER_FILTERS)}
          />
        ) : null}

        <TreasuryLedgerTable
          transactions={filtered}
          editingTransactionId={editTarget?.id ?? null}
          editRow={editTarget ? renderEditRow(editTarget) : null}
          onEdit={handleOpenEdit}
          onDelete={setDeleteTarget}
          onViewAttachment={viewAttachment}
          onDownloadAttachment={downloadAttachment}
        />
      </div>

      {/* ── Delete Confirmation ─────────────────────── */}
      <AlertDialog open={!!deleteTarget} onOpenChange={open => !open && setDeleteTarget(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Trash2 size={16} className="text-destructive" />
              {tl('تأكيد حذف القيد')}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <p>{tl('هل أنت متأكد من حذف هذا القيد؟')}{' '}<strong>{tl('لا يمكن التراجع عن هذا الإجراء.')}</strong></p>
                {deleteTarget && (
                  <div className="bg-muted/50 rounded-lg p-3 border border-border/50 space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">{tl('النوع:')}</span>
                      <span className={`font-semibold ${treasuryTxTypeColorClass(deleteTarget.type)}`}>
                        {treasuryTxTypeLabel(deleteTarget.type)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">{tl('المبلغ:')}</span>
                      <span className="font-bold">{formatCurrency(Number(deleteTarget.amount))}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">{tl('التاريخ:')}</span>
                      <span dir="ltr">{deleteTarget.transaction_date}</span>
                    </div>
                    {deleteTarget.description && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">{tl('البيان:')}</span>
                        <span className="truncate max-w-[180px]">{deleteTarget.description}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tl('إلغاء')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              disabled={isDeletingTransaction}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeletingTransaction ? <Loader2 size={14} className="animate-spin me-1" /> : null}
              {tl('حذف القيد')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
}
