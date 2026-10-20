import { Check, Edit, Loader2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import type { TreasuryAccount, TreasuryCategory, TreasuryTransactionType } from '../types/treasury';
import { changeTransactionType, type TreasuryTransactionForm } from './TreasuryAddTransactionForm';
import { TreasurySelect } from './TreasurySelect';
import { useTl } from '@app/i18n/literals';

type TreasuryApp = Readonly<{ id: string; name: string }>;

export function TreasuryEditTransactionRow({
  form, accounts, categories, apps, isSubmitting,
  onFormChange, onCancel, onSubmit,
}: Readonly<{
  form: TreasuryTransactionForm;
  accounts: readonly TreasuryAccount[];
  categories: readonly TreasuryCategory[];
  apps: readonly TreasuryApp[];
  isSubmitting: boolean;
  onFormChange: (form: TreasuryTransactionForm) => void;
  onCancel: () => void;
  onSubmit: () => void;
}>) {
  const tl = useTl();
  const { t } = useTranslation();
  const updateForm = (updates: Partial<TreasuryTransactionForm>) => onFormChange({ ...form, ...updates });
  const categoryType = form.type === 'income' ? 'income' : 'expense';

  return (
    <tr className="border-b-2 border-primary/20 bg-primary/5">
      <td className="ta-td text-center text-muted-foreground"><Edit size={11} className="inline" /></td>
      <td className="ta-td"><Input type="date" value={form.date} onChange={event => updateForm({ date: event.target.value })} className="h-8 text-xs px-1.5 w-28" /></td>
      <td className="ta-td"><Input value={form.description} onChange={event => updateForm({ description: event.target.value })} placeholder={tl('وصف...')} className="h-8 text-xs px-1.5" /></td>
      <td className="ta-td">
        <TreasurySelect value={form.accountId} onValueChange={accountId => updateForm({ accountId })}
          placeholder={tl('الحساب...')} emptyLabel={tl('الحساب...')}
          options={accounts.map(account => ({ value: account.id, label: account.name }))} className="h-8 w-full text-xs" />
      </td>
      <td className="ta-td">
        <TreasurySelect value={form.type} onValueChange={type => onFormChange(changeTransactionType(form, type as TreasuryTransactionType))}
          placeholder={tl('نوع العملية')} className="h-8 w-full text-xs" options={[
            { value: 'expense', label: tl('مصروف') }, { value: 'income', label: tl('إيراد') }, { value: 'transfer', label: tl('تحويل') },
          ]} />
      </td>
      <td className="ta-td">
        {form.type === 'transfer' ? (
          <TreasurySelect value={form.transferToId} onValueChange={transferToId => updateForm({ transferToId })}
            placeholder={tl('إلى حساب...')} emptyLabel={tl('إلى حساب...')}
            options={accounts.map(account => ({ value: account.id, label: account.name }))} className="h-8 w-full text-xs" />
        ) : (
          <div className="space-y-1">
            <TreasurySelect value={form.categoryId} onValueChange={categoryId => updateForm({ categoryId })}
              placeholder={tl('البند...')} emptyLabel={tl('البند...')}
              options={categories.filter(category => category.type === categoryType).map(category => ({ value: category.id, label: category.name }))} className="h-8 w-full text-xs" />
            {form.type === 'income' ? (
              <TreasurySelect value={form.appId} onValueChange={appId => updateForm({ appId })}
                placeholder={tl('بدون منصة')} emptyLabel={tl('بدون منصة')}
                options={apps.map(app => ({ value: app.id, label: app.name }))} className="h-7 w-full text-xs" />
            ) : null}
          </div>
        )}
      </td>
      <td className="ta-td">
        <Input type="number" min="0" placeholder="0" className="h-8 text-xs px-1.5 text-center"
          value={form.type === 'income' ? form.amount : ''}
          onChange={event => onFormChange({ ...changeTransactionType(form, 'income'), amount: event.target.value })} />
      </td>
      <td className="ta-td">
        <Input type="number" min="0" placeholder="0" className="h-8 text-xs px-1.5 text-center"
          value={form.type !== 'income' ? form.amount : ''}
          onChange={event => onFormChange({ ...changeTransactionType(form, form.type === 'income' ? 'expense' : form.type), amount: event.target.value })} />
      </td>
      <td className="ta-td text-center text-muted-foreground text-xs">—</td>
      <td className="ta-td">
        <div className="flex items-center gap-1 justify-center">
          <Button onClick={onSubmit} disabled={isSubmitting || !form.accountId || !form.amount}
            size="icon" variant="ghost" className="h-11 w-11 shrink-0 text-success hover:bg-success/10  " title={t('save')} aria-label={t('save')}>
            {isSubmitting ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
          </Button>
          <Button onClick={onCancel} disabled={isSubmitting}
            size="icon" variant="ghost" className="h-11 w-11 shrink-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10  " title={t('cancel')} aria-label={t('cancel')}>
            <X size={13} />
          </Button>
        </div>
      </td>
    </tr>
  );
}
