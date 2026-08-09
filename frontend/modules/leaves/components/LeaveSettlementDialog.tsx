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
      toast.success('تمت التصفية', {
        description: `${amount.toLocaleString('en-US')} ر.س عن ${balance.settled_days} يوم`,
        duration: 8000,
      });
      onSettled();
      onClose();
      setMonthlySalary('');
    } catch (error) {
      logError('[Leaves] settlement failed', error);
      toast.error('تعذرت التصفية', { description: getErrorMessage(error), duration: 8000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={Boolean(balance)} onOpenChange={(open) => { if (!open) { onClose(); setMonthlySalary(''); } }}>
      <DialogContent className="sm:max-w-md" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Scale size={18} /> تصفية رصيد الإجازات
          </DialogTitle>
          <DialogDescription>
            المادة 111: يستحق العامل أجرة عن أيام الإجازة المستحقة إذا ترك العمل قبل
            استعمالها. الأجر اليومي = الراتب الشهري ÷ 30.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 py-1">
          <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">المندوب</span>
              <span className="font-semibold">{balance?.employee_name}</span>
            </div>
            <div className="flex justify-between mt-1">
              <span className="text-muted-foreground">الرصيد المستقر</span>
              <span className="font-mono font-bold">{balance?.settled_days} يوم</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="settlement-salary">آخر راتب شهري (ر.س)</Label>
            <Input
              id="settlement-salary"
              type="number"
              inputMode="decimal"
              min={0}
              value={monthlySalary}
              onChange={(e) => setMonthlySalary(e.target.value)}
              placeholder="مثال: 9000"
            />
          </div>

          {settlement && (
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm space-y-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">الأجر اليومي</span>
                <span className="font-mono">{settlement.dailyWage.toLocaleString('en-US')} ر.س</span>
              </div>
              <div className="flex justify-between border-t border-primary/20 pt-1 mt-1">
                <span className="font-medium">المستحق</span>
                <span className="font-mono font-bold text-primary">
                  {settlement.amount.toLocaleString('en-US')} ر.س
                </span>
              </div>
            </div>
          )}

          {/* الرصيد السالب ليس صفراً: إجازة أُخذت سلفاً دَين تجري مقاصته، لا تنازل. */}
          {balance && balance.settled_days < 0 && (
            <p className="flex items-start gap-2 text-xs text-warning">
              <TriangleAlert size={14} className="shrink-0 mt-0.5" />
              <span>
                الرصيد سالب — المبلغ الناتج <span className="font-semibold">يُخصم</span> من
                مستحقات الموظف ولا يُدفع له.
              </span>
            </p>
          )}

          <p className="text-xs text-muted-foreground">
            التصفية تُصفِّر الرصيد بقيد ظاهر في الكشف ولا تُحذف — إعادة التوظيف لاحقاً
            تبدأ باستحقاق جديد.
          </p>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>إلغاء</Button>
          <Button
            disabled={!settlement || busy || balance?.settled_days === 0}
            onClick={() => { handleSettle().catch(() => {}); }}
          >
            {busy ? 'جاري التصفية...' : 'تنفيذ التصفية'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
