import { format } from 'date-fns';
import { Check, Loader2, Paperclip, X } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import type { TreasuryAccount, TreasuryCategory, TreasuryTransactionType } from '../types/treasury';
import { TreasurySelect } from './TreasurySelect';
import { useTl } from '@app/i18n/literals';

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
  const tl = useTl();
  const updateForm = (updates: Partial<TreasuryTransactionForm>) => onFormChange({ ...form, ...updates });
  const categoryType = form.type === 'income' ? 'income' : 'expense';

  return (
    <div className="bg-card border-2 border-primary/30 rounded-xl p-5 shadow-md">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-bold text-sm flex items-center gap-2">
          <span className="w-6 h-6 bg-primary text-primary-foreground rounded-full flex items-center justify-center text-xs font-bold">+</span>{tl('{{value}}تسجيل عملية جديدة', { value: ' ' })}
        </h3>
        <Button variant="ghost" size="icon" aria-label={tl('إلغاء')} className="h-7 w-7" onClick={onCancel}>
          <X size={14} />
        </Button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="flex flex-col gap-1">
          <div className="text-xs font-semibold text-muted-foreground">{tl('التاريخ')}</div>
          <Input type="date" value={form.date} onChange={event => updateForm({ date: event.target.value })} className="h-9 text-xs" />
        </div>
        <div className="flex flex-col gap-1">
          <div className="text-xs font-semibold text-muted-foreground">{tl('نوع العملية')}</div>
          <TreasurySelect value={form.type} onValueChange={type => onFormChange(changeTransactionType(form, type as TreasuryTransactionType))}
            placeholder={tl('نوع العملية')} options={[
              { value: 'expense', label: tl('مصروف') }, { value: 'income', label: tl('إيراد') }, { value: 'transfer', label: tl('تحويل داخلي') },
            ]} />
        </div>
        <div className="flex flex-col gap-1">
          <div className="text-xs font-semibold text-muted-foreground">{form.type === 'transfer' ? tl('من حساب') : tl('الحساب')}</div>
          <TreasurySelect value={form.accountId} onValueChange={accountId => updateForm({ accountId })} placeholder={tl('اختر الحساب...')}
            emptyLabel={tl('اختر الحساب...')} options={accounts.map(account => ({ value: account.id, label: account.name }))} />
        </div>
        {form.type === 'transfer' ? (
          <div className="flex flex-col gap-1">
            <div className="text-xs font-semibold text-muted-foreground">{tl('إلى حساب')}</div>
            <TreasurySelect value={form.transferToId} onValueChange={transferToId => updateForm({ transferToId })} placeholder={tl('اختر الحساب...')}
              emptyLabel={tl('اختر الحساب...')} options={accounts.filter(account => account.id !== form.accountId).map(account => ({ value: account.id, label: account.name }))} />
          </div>
        ) : (
          <div className="flex flex-col gap-1">
            <div className="text-xs font-semibold text-muted-foreground">{tl('البند')}</div>
            <TreasurySelect value={form.categoryId} onValueChange={categoryId => updateForm({ categoryId })} placeholder={tl('اختر البند...')}
              emptyLabel={tl('اختر البند...')} options={categories.filter(category => category.type === categoryType).map(category => ({ value: category.id, label: category.name }))} />
          </div>
        )}
        {form.type === 'income' ? (
          <div className="flex flex-col gap-1">
            <div className="text-xs font-semibold text-muted-foreground">{tl('المنصة / الشركة')}{' '}<span className="text-muted-foreground/60">{tl('(اختياري)')}</span></div>
            <TreasurySelect value={form.appId} onValueChange={appId => updateForm({ appId })} placeholder={tl('بدون منصة')}
              emptyLabel={tl('بدون منصة')} options={apps.map(app => ({ value: app.id, label: app.name }))} />
          </div>
        ) : null}
        <div className="flex flex-col gap-1">
          <div className="text-xs font-semibold text-muted-foreground">{tl('المبلغ (ر.س)')}</div>
          <Input type="number" min="0" placeholder="0.00" value={form.amount} onChange={event => updateForm({ amount: event.target.value })} className="h-9 text-xs" />
        </div>
        <div className="flex flex-col gap-1 md:col-span-2">
          <div className="text-xs font-semibold text-muted-foreground">{tl('البيان / الوصف')}</div>
          <Input value={form.description} onChange={event => updateForm({ description: event.target.value })} placeholder={tl('وصف العملية...')} className="h-9 text-xs" />
        </div>
        <div className="flex flex-col gap-1">
          <div className="text-xs font-semibold text-muted-foreground">{tl('مرفق')}</div>
          <label className="flex items-center gap-2 h-9 px-3 border border-input rounded-lg cursor-pointer hover:bg-muted transition-colors text-xs text-muted-foreground">
            <Paperclip size={13} className={file ? 'text-primary' : ''} />
            <span className="truncate">{file ? file.name : tl('إرفاق ملف...')}</span>
            <input type="file" className="hidden" onChange={event => onFileChange(event.target.files?.[0] || null)} accept="image/*,.pdf" />
          </label>
        </div>
      </div>
      <div className="flex items-center gap-2 justify-end mt-4 pt-4 border-t border-border/50">
        <Button variant="outline" size="sm" onClick={onCancel}>{tl('إلغاء')}</Button>
        <Button size="sm" onClick={onSubmit} disabled={isSubmitting || !form.accountId || !form.amount || Number(form.amount) <= 0} className="gap-1">
          {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
          {tl('حفظ العملية')}
        </Button>
      </div>
    </div>
  );
}
