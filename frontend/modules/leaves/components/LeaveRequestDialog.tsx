import { useId, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarPlus,
  TriangleAlert,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Plane,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { Button } from '@shared/components/ui/button';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { ResizableTextarea } from '@shared/components/ui/resizable-textarea';
import { Combobox } from '@shared/components/ui/combobox';
import { DateField } from '@shared/components/ui/date-field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { toast } from '@shared/components/ui/sonner';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import { defaultQueryRetry } from '@shared/lib/query';
import { employeeService } from '@services/employeeService';
import { leaveService } from '@services/leaveService';
import {
  calcLeaveDays,
  calcDetailedTenure,
  checkLeaveEligibility,
  checkFlightTicketEligibility,
  type LeavePolicy,
} from '@modules/leaves/lib/leaveCalculations';
import type { LeaveBalance } from '@modules/leaves/types/leave.types';

const DEFAULT_POLICY: LeavePolicy = {
  days_before_threshold: 21,
  days_after_threshold: 30,
  seniority_threshold_years: 5,
  max_carryover_days: null,
  carryover_expiry_months: 12,
  count_weekly_rest: true,
  extend_on_holiday: true,
  flight_ticket_cycle_years: 2,
};

type Props = Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
  policy: LeavePolicy | null;
  balances: LeaveBalance[];
}>;

export function LeaveRequestDialog({ open, onOpenChange, onCreated, policy, balances }: Props) {
  const formId = useId();
  const [employeeId, setEmployeeId] = useState('');
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [includesFlightTicket, setIncludesFlightTicket] = useState(false);
  const [flightTicketNotes, setFlightTicketNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const activePolicy = policy ?? DEFAULT_POLICY;

  const { data: employees = [] } = useQuery({
    queryKey: ['leaves', 'employees-for-request'],
    enabled: open,
    queryFn: () => employeeService.getActiveEmployees(),
    retry: defaultQueryRetry,
    staleTime: 300_000,
  });

  const employeeOptions = useMemo(
    () => employees.map((emp) => ({ value: emp.id, label: emp.name })),
    [employees]
  );

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === employeeId) ?? null,
    [employees, employeeId]
  );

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

  const breakdown = useMemo(() => {
    if (!startDate || !endDate || !activePolicy || endDate < startDate) return null;
    return calcLeaveDays(startDate, endDate, holidays, activePolicy);
  }, [startDate, endDate, holidays, activePolicy]);

  const balance = balances.find((row) => row.employee_id === employeeId);
  const affectsBalance = selectedType?.affects_balance ?? false;
  const deducted = affectsBalance ? (breakdown?.deductedDays ?? 0) : 0;
  const remainingAfter = balance ? balance.available_days - deducted : null;

  // Tenure & Eligibility Evaluation
  const employeeJoinDate = balance?.join_date ?? null;
  const tenure = useMemo(
    () => calcDetailedTenure(employeeJoinDate, startDate || undefined),
    [employeeJoinDate, startDate]
  );

  const eligibility = useMemo(
    () => checkLeaveEligibility({
      joinDateIso: employeeJoinDate,
      availableDays: balance?.available_days ?? 0,
      usedDays: balance?.used_days ?? 0,
      encashedDays: balance?.encashed_days ?? 0,
      requestedDays: deducted,
      asOfIso: startDate || undefined,
      policy: activePolicy,
    }),
    [employeeJoinDate, balance, deducted, startDate, activePolicy]
  );

  const ticketEligibility = useMemo(
    () => checkFlightTicketEligibility({
      joinDateIso: employeeJoinDate,
      lastTicketDateIso: balance?.last_ticket_date,
      asOfIso: startDate || undefined,
      cycleYears: activePolicy.flight_ticket_cycle_years,
    }),
    [employeeJoinDate, balance, startDate, activePolicy]
  );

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
    setIncludesFlightTicket(false);
    setFlightTicketNotes('');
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
        includes_flight_ticket: includesFlightTicket,
        flight_ticket_notes: flightTicketNotes.trim() || null,
      });
      toast.success('تم تسجيل الطلب', { description: 'بانتظار الاعتماد' });
      onCreated();
      onOpenChange(false);
      reset();
    } catch (error) {
      logError('[Leaves] create request failed', error);
      toast.error('تعذر تسجيل الطلب', { description: getErrorMessage(error), duration: 8000 });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) reset(); onOpenChange(next); }}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarPlus size={18} /> طلب إجازة جديد
          </DialogTitle>
          <DialogDescription>
            احتساب مدة الخدمة وفق نظام العمل السعودي (المادة 109) وتذاكر الطيران السنوية.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 py-1">
          <div className="space-y-1.5">
            <Label htmlFor={`${formId}-employee`}>المندوب</Label>
            <Combobox
              id={`${formId}-employee`}
              options={employeeOptions}
              value={employeeId}
              onChange={(val) => setEmployeeId(val)}
              placeholder="ابحث عن اسم المندوب..."
            />
          </div>

          {/* بطاقة مدة الخدمة والاستحقاق النظامي وفق المادة 109 */}
          {selectedEmployee && (
            <div className="rounded-xl border border-border/70 bg-card p-3.5 space-y-2.5 shadow-sm text-xs">
              <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-2">
                <span className="font-bold text-foreground flex items-center gap-1.5">
                  <Calendar size={13} className="text-primary" />
                  الملف التعاقدي وأهلية الإجازة
                </span>
                <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border font-mono ${eligibility.badgeClass}`}>
                  {eligibility.isEligible ? <CheckCircle2 size={11} /> : <AlertTriangle size={11} />}
                  {eligibility.statusLabel}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="p-2 rounded-lg bg-muted/30 border border-border/30">
                  <span className="text-muted-foreground block text-[10px]">مدة الخدمة بالشركة:</span>
                  <span className="font-bold text-foreground">{tenure.formattedArabic}</span>
                  {employeeJoinDate && (
                    <span className="text-[10px] text-muted-foreground block mt-0.5 font-mono">
                      (تاريخ المباشرة: {employeeJoinDate})
                    </span>
                  )}
                </div>

                <div className="p-2 rounded-lg bg-muted/30 border border-border/30">
                  <span className="text-muted-foreground block text-[10px]">استحقاق نظام العمل (م109):</span>
                  <span className="font-bold text-foreground font-mono">
                    {eligibility.annualEntitlementDays} يوماً / سنة
                  </span>
                  <span className="text-[10px] text-muted-foreground block mt-0.5 font-mono">
                    ({eligibility.monthlyAccrualRate} يوم/شهر)
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] pt-1">
                <span className="text-muted-foreground">الرصيد المتاح حالياً:</span>
                <span className={`font-black font-mono ${balance && balance.available_days > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {balance ? balance.available_days.toFixed(2) : '0.00'} يوم
                </span>
              </div>

              <p className={`text-[11px] p-2 rounded-lg border ${
                eligibility.isEligible
                  ? 'bg-emerald-500/5 text-emerald-800 dark:text-emerald-300 border-emerald-500/20'
                  : 'bg-rose-500/5 text-rose-800 dark:text-rose-300 border-rose-500/20'
              }`}>
                {eligibility.message}
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <Label id={`${formId}-type-label`}>نوع الإجازة</Label>
            <Select value={leaveTypeId} onValueChange={setLeaveTypeId}>
              <SelectTrigger aria-labelledby={`${formId}-type-label`}><SelectValue placeholder="اختر النوع" /></SelectTrigger>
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

          {/* خيار تذكرة الطيران */}
          <div className="rounded-xl border border-border/70 bg-card p-3 space-y-2">
            <div className="flex items-center justify-between">
              <Checkbox
                checked={includesFlightTicket}
                onCheckedChange={(checked) => setIncludesFlightTicket(Boolean(checked))}
                className="text-xs font-bold text-foreground"
              >
                <span className="flex items-center gap-1.5 ms-1">
                  <Plane size={14} className="text-primary" />
                  طلب تذكرة طيران مع الإجازة
                </span>
              </Checkbox>

              <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md border font-mono ${ticketEligibility.badgeClass}`}>
                {ticketEligibility.statusLabel}
              </span>
            </div>

            {includesFlightTicket && (
              <div className="space-y-1.5 pt-1 border-t border-border/30 mt-1">
                <p className="text-[11px] text-muted-foreground">
                  {ticketEligibility.message}
                </p>
                <Input
                  aria-label="ملاحظات تذكرة الطيران"
                  type="text"
                  placeholder="ملاحظات التذكرة (جهة السفر، المطار، رقم الحجز إن وجد)..."
                  value={flightTicketNotes}
                  onChange={(e) => setFlightTicketNotes(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            )}
          </div>

          <ResizableTextarea
            label="السبب (اختياري)"
            id="leave-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            resizeMode="vertical"
            minHeight={70}
          />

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
