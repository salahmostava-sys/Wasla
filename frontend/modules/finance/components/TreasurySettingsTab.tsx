import React, { useState } from 'react';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { useTreasury } from '../hooks/useTreasury';
import type { TreasuryAccountType, TreasuryCategoryType } from '../types/treasury';
import { Landmark, Wallet, Banknote, Tag, Plus, Trash2 } from 'lucide-react';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@shared/components/ui/alert-dialog';
import { tl, useTl } from '@app/i18n/literals';

function treasuryAccountTypeLabel(type: TreasuryAccountType): string {
  if (type === 'bank') return tl('بنك');
  if (type === 'custody') return tl('عهدة');
  return tl('كاش');
}

// ── Reusable Delete Confirm Dialog ────────────────────────────────────────────
function DeleteConfirmDialog({
  open, onOpenChange, title, description, onConfirm,
}: Readonly<{
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description: string;
  onConfirm: () => void | Promise<void>;
}>) {
  const tl = useTl();
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent dir="rtl">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{tl('إلغاء')}</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={onConfirm}
          >
            {tl('حذف')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function TreasurySettingsTab() {
  const tl = useTl();
  const { accounts, categories, createAccount, createCategory, deleteAccount, deleteCategory } = useTreasury('', '', { balances: false, transactions: false });
  
  const [newAccName, setNewAccName] = useState('');
  const [newAccType, setNewAccType] = useState<TreasuryAccountType>('bank');
  
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<TreasuryCategoryType>('expense');

  // ── Delete confirmation state ──────────────────────────────────────────────
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string; kind: 'account' | 'category' } | null>(null);

  const handleAddAccount = async () => {
    if (!newAccName.trim()) return;
    await createAccount({ name: newAccName, type: newAccType, initial_balance: 0 });
    setNewAccName('');
  };

  const handleAddCategory = async () => {
    if (!newCatName.trim()) return;
    await createCategory({ name: newCatName, type: newCatType });
    setNewCatName('');
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.kind === 'account') {
      await deleteAccount(deleteTarget.id);
    } else {
      await deleteCategory(deleteTarget.id);
    }
    setDeleteTarget(null);
  };

  return (
    <>
      <DeleteConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(v) => { if (!v) setDeleteTarget(null); }}
        title={deleteTarget?.kind === 'account' ? tl('حذف الحساب') : tl('حذف البند')}
        description={
          deleteTarget?.kind === 'account'
            ? tl('هل أنت متأكد من حذف الحساب "{{name}}"؟ لا يمكن التراجع عن هذا الإجراء.', { name: deleteTarget?.name })
            : tl('هل أنت متأكد من حذف البند "{{name}}"؟ لا يمكن التراجع عن هذا الإجراء.', { name: deleteTarget?.name })
        }
        onConfirm={handleConfirmDelete}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-4">
        
        {/* Accounts Settings */}
        <div className="bg-card shadow-sm border border-border rounded-xl p-5">
          <h3 className="font-bold mb-4 flex items-center gap-2 text-foreground">
            <Landmark size={18} className="text-primary" />
            {tl('إدارة الحسابات والعهد')}
          </h3>
          
          <div className="flex flex-col md:flex-row gap-2 mb-4">
            <Input 
              value={newAccName} 
              onChange={e => setNewAccName(e.target.value)} 
              placeholder={tl('اسم الحساب (مثال: بنك الراجحي)')} 
              className="flex-1"
            />
            <Select value={newAccType} onValueChange={value => setNewAccType(value as TreasuryAccountType)}>
              <SelectTrigger className="h-[38px] min-w-28 text-sm">
                <SelectValue placeholder={tl('نوع الحساب')} />
              </SelectTrigger>
              <SelectContent dir="rtl">
                <SelectItem value="bank">{tl('بنك')}</SelectItem>
                <SelectItem value="cash">{tl('كاش')}</SelectItem>
                <SelectItem value="custody">{tl('عهدة')}</SelectItem>
              </SelectContent>
            </Select>
            <Button onClick={handleAddAccount} disabled={!newAccName.trim()} className="shrink-0 gap-1">
              <Plus size={16} />{' '}{tl('إضافة')}
            </Button>
          </div>

          <div className="space-y-2">
            {accounts.map(acc => (
              <div key={acc.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/50 group">
                <div className="flex items-center gap-2">
                  {acc.type === 'bank' && <Landmark size={14} className="text-primary" />}
                  {acc.type === 'custody' && <Wallet size={14} className="text-primary" />}
                  {acc.type === 'cash' && <Banknote size={14} className="text-success" />}
                  <span className="font-medium text-sm">{acc.name}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                    {treasuryAccountTypeLabel(acc.type)}
                  </span>
                  <Button
                    onClick={() => setDeleteTarget({ id: acc.id, name: acc.name, kind: 'account' })}
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive"
                    title={tl('حذف الحساب')}
                    type="button"
                  >
                    <Trash2 size={14} className="text-destructive" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Categories Settings */}
        <div className="bg-card shadow-sm border border-border rounded-xl p-5">
          <h3 className="font-bold mb-4 flex items-center gap-2 text-foreground">
            <Tag size={18} className="text-primary" />
            {tl('إدارة بنود المصاريف والإيرادات')}
          </h3>
          
          <div className="flex flex-col md:flex-row gap-2 mb-4">
            <Input 
              value={newCatName} 
              onChange={e => setNewCatName(e.target.value)} 
              placeholder={tl('اسم البند (مثال: صيانة سيارات)')} 
              className="flex-1"
            />
            <Select value={newCatType} onValueChange={value => setNewCatType(value as TreasuryCategoryType)}>
              <SelectTrigger className="h-[38px] min-w-28 text-sm">
                <SelectValue placeholder={tl('نوع البند')} />
              </SelectTrigger>
              <SelectContent dir="rtl">
                <SelectItem value="expense">{tl('مصروف')}</SelectItem>
                <SelectItem value="income">{tl('إيراد')}</SelectItem>
              </SelectContent>
            </Select>
            <Button onClick={handleAddCategory} disabled={!newCatName.trim()} className="shrink-0 gap-1">
              <Plus size={16} />{' '}{tl('إضافة')}
            </Button>
          </div>

          <div className="space-y-2">
            {categories.map(cat => (
              <div key={cat.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/50 group">
                <span className="font-medium text-sm">{cat.name}</span>
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${cat.type === 'income' ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive'}`}>
                    {cat.type === 'income' ? tl('إيراد') : tl('مصروف')}
                  </span>
                  <Button
                    onClick={() => setDeleteTarget({ id: cat.id, name: cat.name, kind: 'category' })}
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive"
                    title={tl('حذف البند')}
                    type="button"
                  >
                    <Trash2 size={14} className="text-destructive" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
        
      </div>
    </>
  );
}
