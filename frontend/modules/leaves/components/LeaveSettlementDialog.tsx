import { useTranslation } from 'react-i18next';
import { useState } from 'react';
import { Scale, TriangleAlert } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { toast } from '@shared/components/ui/sonner';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import { leaveService } from '@services/leaveService';
import { calcArticle111Settlement } from '@modules/leaves/lib/leaveCalculations';
import type { LeaveBalance } from '@modules/leaves/types/leave.types';

type Props = Readonly<{
  balance: LeaveBalance | null;
  onClose: () => void;
  onSettled: () => void;
}>;

/**
 * تصفية المادة 111 عند انتهاء الخدمة.
 *
 * الراتب الشهري يُدخل يدوياً ولا يُقرأ تلقائياً من ملف الموظف: أساس الأجر
 * لأصحاب الأجر المتغير (المناديب بالقطعة) قرار إداري لا استنتاج، وملء الخانة
 * تلقائياً من `base_salary` كان سيجعل رقماً غير صحيح يبدو مؤكَّداً.
 */
export function LeaveSettlementDialog({ balance, onClose, onSettled }: Props) {
  const { t, i18n } = useTranslation();
  const [monthlySalary, setMonthlySalary] = useState('');
  const [busy, setBusy] = useState(false);

  const salary = Number(monthlySalary);
  const salaryValid = monthlySalary.trim() !== '' && Number.isFinite(salary) && salary > 0;
  const settlement = salaryValid && balance
    ? calcArticle111Settlement(balance.settled_days, salary)
    : null;

  const handleSettle = async () => {
    if (!balance || !settlement) return;
    setBusy(true);
    try {
      const amount = await leaveService.settleBalance(balance.employee_id, settlement.dailyWage);
      toast.success(t('leaveSettlementSaved'), {
        description: t('leaveSettlementResult', { amount: amount.toLocaleString('en-US'), days: balance.settled_days }),
        duration: 8000,
      });
      onSettled();
      onClose();
      setMonthlySalary('');
    } catch (error) {
      logError('[Leaves] settlement failed', error);
      toast.error(t('leaveSettlementFailed'), { description: getErrorMessage(error), duration: 8000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={Boolean(balance)} onOpenChange={(open) => { if (!open) { onClose(); setMonthlySalary(''); } }}>
      <DialogContent className="sm:max-w-md" dir={i18n.dir()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Scale size={18} /> {t('leaveSettlementTitle')} </DialogTitle>
          <DialogDescription>
            {t('leaveSettlementDescription')}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 py-1">
          <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t('leaveRepresentative')}</span>
              <span className="font-semibold">{balance?.employee_name}</span>
            </div>
            <div className="flex justify-between mt-1">
              <span className="text-muted-foreground">{t('leaveSettledBalance')}</span>
              <span className="font-mono font-bold">{balance?.settled_days} {t('leaveDayUnit')} </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settlement-salary">{t('leaveLastSalary')}</Label>
            <Input
              id="settlement-salary"
              aria-label={t('leaveLastSalary')}
              type="number"
              inputMode="decimal"
              min={0}
              value={monthlySalary}
              onChange={(e) => setMonthlySalary(e.target.value)}
              placeholder={t('leaveSalaryPlaceholder')}
            />
          </div>

          {settlement && (
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm space-y-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t('leaveDailyWage')}</span>
                <span className="font-mono">{settlement.dailyWage.toLocaleString('en-US')} {t('leaveCurrency')} </span>
              </div>
              <div className="flex justify-between border-t border-primary/20 pt-1 mt-1">
                <span className="font-medium">{t('leaveAmountDue')}</span>
                <span className="font-mono font-bold text-primary">
                  {settlement.amount.toLocaleString('en-US')} {t('leaveCurrency')} </span>
              </div>
            </div>
          )}

          {/* الرصيد السالب ليس صفراً: إجازة أُخذت سلفاً دَين تجري مقاصته، لا تنازل. */}
          {balance && balance.settled_days < 0 && (
            <p className="flex items-start gap-2 text-xs text-warning">
              <TriangleAlert size={14} className="shrink-0 mt-0.5" />
              <span>
                {t('leaveNegativeSettlement')}
              </span>
            </p>
          )}

          <p className="text-xs text-muted-foreground">
            {t('leaveSettlementHint')}
          </p>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>{t('leaveCancel')}</Button>
          <Button
            disabled={!settlement || busy || balance?.settled_days === 0}
            onClick={() => { handleSettle().catch(() => {}); }}
          >
            {busy ? t('leaveSettling') : t('leaveExecuteSettlement')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
