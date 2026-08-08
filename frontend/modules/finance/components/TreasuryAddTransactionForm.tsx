import { format } from 'date-fns';
import { Check, Loader2, Paperclip, X } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import type { TreasuryAccount, TreasuryCategory, TreasuryTransactionType } from '../types/treasury';
import { TreasurySelect } from './TreasurySelect';

export type TreasuryTransactionForm = {
  type: TreasuryTransactionType;
  accountId: string;
  categoryId: string;
  transferToId: string;
  appId: string;
  amount: string;
  description: string;
  date: string;
};

type TreasuryApp = Readonly<{ id: string; name: string }>;

export function createEmptyTransactionForm(): TreasuryTransactionForm {
  return {
    type: 'expense', accountId: '', categoryId: '', transferToId: '',
    appId: '', amount: '', description: '', date: format(new Date(), 'yyyy-MM-dd'),
  };
}

export function changeTransactionType(
  form: TreasuryTransactionForm,
  type: TreasuryTransactionType,
): TreasuryTransactionForm {
  return {
    ...form,
    type,
    categoryId: type === 'transfer' ? '' : form.categoryId,
    transferToId: type === 'transfer' ? form.transferToId : '',
    appId: type === 'income' ? form.appId : '',
  };
}

export function TreasuryAddTransactionForm({
  form, file, accounts, categories, apps, isSubmitting,
  onFormChange, onFileChange, onCancel, onSubmit,
}: Readonly<{
  form: TreasuryTransactionForm;
  file: File | null;
  accounts: readonly TreasuryAccount[];
  categories: readonly TreasuryCategory[];
  apps: readonly TreasuryApp[];
  isSubmitting: boolean;
  onFormChange: (form: TreasuryTransactionForm) => void;
  onFileChange: (file: File | null) => void;
  onCancel: () => void;
  onSubmit: () => void;
}>) {
  const updateForm = (updates: Partial<TreasuryTransactionForm>) => onFormChange({ ...form, ...updates });
  const categoryType = form.type === 'income' ? 'income' : 'expense';

  return (
    <div className="bg-card border-2 border-primary/30 rounded-xl p-5 shadow-md">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-bold text-sm flex items-center gap-2">
          <span className="w-6 h-6 bg-primary text-primary-foreground rounded-full flex items-center justify-center text-xs font-bold">+</span>{' '}
          تسجيل عملية جديدة
        </h3>
        <Button variant="ghost" size="icon" aria-label="إلغاء" className="h-7 w-7" onClick={onCancel}>
          <X size={14} />
        </Button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <div className="flex flex-col gap-1">
          <div className="text-[11px] font-semibold text-muted-foreground">التاريخ</div>
          <Input type="date" value={form.date} onChange={event => updateForm({ date: event.target.value })} className="h-9 text-xs" />
        </div>
        <div className="flex flex-col gap-1">
          <div className="text-[11px] font-semibold text-muted-foreground">نوع العملية</div>
          <TreasurySelect value={form.type} onValueChange={type => onFormChange(changeTransactionType(form, type as TreasuryTransactionType))}
            placeholder="نوع العملية" options={[
              { value: 'expense', label: 'مصروف' }, { value: 'income', label: 'إيراد' }, { value: 'transfer', label: 'تحويل داخلي' },
            ]} />
        </div>
        <div className="flex flex-col gap-1">
          <div className="text-[11px] font-semibold text-muted-foreground">{form.type === 'transfer' ? 'من حساب' : 'الحساب'}</div>
          <TreasurySelect value={form.accountId} onValueChange={accountId => updateForm({ accountId })} placeholder="اختر الحساب..."
            emptyLabel="اختر الحساب..." options={accounts.map(account => ({ value: account.id, label: account.name }))} />
        </div>
        {form.type === 'transfer' ? (
          <div className="flex flex-col gap-1">
            <div className="text-[11px] font-semibold text-muted-foreground">إلى حساب</div>
            <TreasurySelect value={form.transferToId} onValueChange={transferToId => updateForm({ transferToId })} placeholder="اختر الحساب..."
              emptyLabel="اختر الحساب..." options={accounts.filter(account => account.id !== form.accountId).map(account => ({ value: account.id, label: account.name }))} />
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <div className="text-[11px] font-semibold text-muted-foreground">البند</div>
            <TreasurySelect value={form.categoryId} onValueChange={categoryId => updateForm({ categoryId })} placeholder="اختر البند..."
              emptyLabel="اختر البند..." options={categories.filter(category => category.type === categoryType).map(category => ({ value: category.id, label: category.name }))} />
          </div>
        )}
        {form.type === 'income' ? (
          <div className="flex flex-col gap-1">
            <div className="text-[11px] font-semibold text-muted-foreground">المنصة / الشركة <span className="text-muted-foreground/60">(اختياري)</span></div>
            <TreasurySelect value={form.appId} onValueChange={appId => updateForm({ appId })} placeholder="بدون منصة"
              emptyLabel="بدون منصة" options={apps.map(app => ({ value: app.id, label: app.name }))} />
          </div>
        ) : null}
        <div className="flex flex-col gap-1">
          <div className="text-[11px] font-semibold text-muted-foreground">المبلغ (ر.س)</div>
          <Input type="number" min="0" placeholder="0.00" value={form.amount} onChange={event => updateForm({ amount: event.target.value })} className="h-9 text-xs" />
        </div>
        <div className="flex flex-col gap-1 md:col-span-2">
          <div className="text-[11px] font-semibold text-muted-foreground">البيان / الوصف</div>
          <Input value={form.description} onChange={event => updateForm({ description: event.target.value })} placeholder="وصف العملية..." className="h-9 text-xs" />
        </div>
        <div className="flex flex-col gap-1">
          <div className="text-[11px] font-semibold text-muted-foreground">مرفق</div>
          <label className="flex items-center gap-2 h-9 px-3 border border-input rounded-lg cursor-pointer hover:bg-muted transition-colors text-xs text-muted-foreground">
            <Paperclip size={13} className={file ? 'text-primary' : ''} />
            <span className="truncate">{file ? file.name : 'إرفاق ملف...'}</span>
            <input type="file" className="hidden" onChange={event => onFileChange(event.target.files?.[0] || null)} accept="image/*,.pdf" />
          </label>
        </div>
      </div>
      <div className="flex items-center gap-2 justify-end mt-4 pt-4 border-t border-border/50">
        <Button variant="outline" size="sm" onClick={onCancel}>إلغاء</Button>
        <Button size="sm" onClick={onSubmit} disabled={isSubmitting || !form.accountId || !form.amount || Number(form.amount) <= 0} className="gap-1">
          {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
          حفظ العملية
        </Button>
      </div>
    </div>
  );
}
