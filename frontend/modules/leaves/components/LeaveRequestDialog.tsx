import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarPlus, TriangleAlert } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { Button } from '@shared/components/ui/button';
import { Label } from '@shared/components/ui/label';
import { Textarea } from '@shared/components/ui/textarea';
import { DateField } from '@shared/components/ui/date-field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { toast } from '@shared/components/ui/sonner';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import { defaultQueryRetry } from '@shared/lib/query';
import { employeeService } from '@services/employeeService';
import { leaveService } from '@services/leaveService';
import { calcLeaveDays, type LeavePolicy } from '@modules/leaves/lib/leaveCalculations';
import type { LeaveBalance } from '@modules/leaves/types/leave.types';

type Props = Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
  policy: LeavePolicy | null;
  balances: LeaveBalance[];
}>;

export function LeaveRequestDialog({ open, onOpenChange, onCreated, policy, balances }: Props) {
  const [employeeId, setEmployeeId] = useState('');
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const { data: employees = [] } = useQuery({
    queryKey: ['leaves', 'employees-for-request'],
    enabled: open,
    queryFn: () => employeeService.getActiveEmployees(),
    retry: defaultQueryRetry,
    staleTime: 300_000,
  });

  const { data: leaveTypes = [] } = useQuery({
    queryKey: ['leaves', 'types'],
    enabled: open,
    queryFn: () => leaveService.getLeaveTypes(),
    retry: defaultQueryRetry,
    staleTime: 300_000,
  });

  const { data: holidays = [] } = useQuery({
    queryKey: ['leaves', 'holidays'],
    enabled: open,
    queryFn: () => leaveService.getHolidays(),
    retry: defaultQueryRetry,
    staleTime: 300_000,
  });

  const selectedType = leaveTypes.find((type) => type.id === leaveTypeId);

  /**
   * يُحسب فوراً مع كل تغيير في التواريخ بدل الانتظار حتى الحفظ — الفرق بين
   * «15 يوماً» و«11 يوماً تُخصم» بسبب عيد يتخلل الفترة هو بالضبط ما يحتاج طالب
   * الإجازة أن يراه قبل أن يقرر، لا بعد أن يُقيَّد الخصم.
   */
  const breakdown = useMemo(() => {
    if (!startDate || !endDate || !policy || endDate < startDate) return null;
    return calcLeaveDays(startDate, endDate, holidays, policy);
  }, [startDate, endDate, holidays, policy]);

  const balance = balances.find((row) => row.employee_id === employeeId);
  const affectsBalance = selectedType?.affects_balance ?? false;
  const deducted = affectsBalance ? (breakdown?.deductedDays ?? 0) : 0;
  const remainingAfter = balance ? balance.available_days - deducted : null;

  const canSubmit =
    Boolean(employeeId && leaveTypeId && startDate && endDate) &&
    endDate >= startDate &&
    (breakdown?.deductedDays ?? 0) > 0 &&
    !busy;

  const reset = () => {
    setEmployeeId('');
    setLeaveTypeId('');
    setStartDate('');
    setEndDate('');
    setReason('');
  };

  const handleSubmit = async () => {
    if (!breakdown) return;
    setBusy(true);
    try {
      await leaveService.createRequest({
        employee_id: employeeId,
        leave_type_id: leaveTypeId,
        start_date: startDate,
        end_date: endDate,
        calendar_days: breakdown.calendarDays,
        holiday_extension_days: breakdown.holidayExtensionDays,
        deducted_days: affectsBalance ? breakdown.deductedDays : 0,
        reason: reason.trim() || null,
      });
      toast.success('تم تسجيل الطلب', { description: 'بانتظار الاعتماد' });
      onCreated();
      onOpenChange(false);
      reset();
    } catch (error) {
      logError('[Leaves] create request failed', error);
      // التداخل مع طلب آخر يرفضه trigger في قاعدة البيانات برسالة واضحة،
      // فتُمرَّر كما هي بدل استبدالها برسالة عامة تخفي السبب.
      toast.error('تعذر تسجيل الطلب', { description: getErrorMessage(error), duration: 8000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) reset(); onOpenChange(next); }}>
      <DialogContent className="sm:max-w-lg" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarPlus size={18} /> طلب إجازة جديد
          </DialogTitle>
          <DialogDescription>
            أيام العيد التي تتخلل الإجازة تُمدّدها ولا تُخصم من الرصيد.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 py-1">
          <div className="space-y-1.5">
            <Label>المندوب</Label>
            <Select value={employeeId} onValueChange={setEmployeeId}>
              <SelectTrigger><SelectValue placeholder="اختر المندوب" /></SelectTrigger>
              <SelectContent>
                {employees.map((employee) => (
                  <SelectItem key={employee.id} value={employee.id}>{employee.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>نوع الإجازة</Label>
            <Select value={leaveTypeId} onValueChange={setLeaveTypeId}>
              <SelectTrigger><SelectValue placeholder="اختر النوع" /></SelectTrigger>
              <SelectContent>
                {leaveTypes.map((type) => (
                  <SelectItem key={type.id} value={type.id}>{type.name_ar}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <DateField label="من" value={startDate} onChange={setStartDate} isRequired />
            <DateField label="إلى" value={endDate} onChange={setEndDate} minValue={startDate || undefined} isRequired />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="leave-reason">السبب (اختياري)</Label>
            <Textarea
              id="leave-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
            />
          </div>

          {breakdown && (
            <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm space-y-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">أيام الفترة</span>
                <span className="font-mono font-semibold">{breakdown.calendarDays}</span>
              </div>
              {breakdown.holidayExtensionDays > 0 && (
                <div className="flex justify-between text-success">
                  <span>أيام أعياد لا تُخصم</span>
                  <span className="font-mono font-semibold">−{breakdown.holidayExtensionDays}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-border pt-1 mt-1">
                <span className="font-medium">يُخصم من الرصيد</span>
                <span className="font-mono font-bold text-primary">
                  {affectsBalance ? breakdown.deductedDays : 0}
                </span>
              </div>
              {!affectsBalance && selectedType && (
                <p className="text-xs text-muted-foreground">
                  إجازة «{selectedType.name_ar}» لا تُخصم من رصيد الإجازة السنوية.
                </p>
              )}
            </div>
          )}

          {/* الرصيد السالب مسموح عمداً (إجازة سلفاً) لكنه يُنبَّه عليه قبل الحفظ لا بعده. */}
          {remainingAfter !== null && remainingAfter < 0 && affectsBalance && (
            <p className="flex items-start gap-2 text-xs text-warning">
              <TriangleAlert size={14} className="shrink-0 mt-0.5" />
              <span>
                الرصيد بعد الاعتماد سيصبح {remainingAfter.toFixed(2)} يوم — إجازة مأخوذة سلفاً
                تُقتطع من مستحقات نهاية الخدمة.
              </span>
            </p>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>إلغاء</Button>
          <Button disabled={!canSubmit} onClick={() => { handleSubmit().catch(() => {}); }}>
            {busy ? 'جاري الحفظ...' : 'تسجيل الطلب'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
