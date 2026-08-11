import { useMemo, useState } from 'react';
import { Send, Check, Copy, MessageSquare, AlertCircle, Loader2 } from 'lucide-react';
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
import { ScrollArea } from '@shared/components/ui/scroll-area';
import { toast } from '@shared/components/ui/sonner';
import { sendTelegramBroadcast } from '@services/telegramService';
import type { ViolationRecord } from '@modules/violations/types/violation.types';
import { buildViolationCellText } from '@modules/violations/lib/violationTableColumns';

type Props = Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  violations: ViolationRecord[];
}>;

export function buildRiderUnpaidMessage(employeeName: string, items: ViolationRecord[]): string {
  const totalAmount = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  const lines = [
    `⚠️ *تنبيه مخالفات مرورية غير مسددة*`,
    `المندوب: ${employeeName}`,
    `إجمالي المبلغ: ${totalAmount.toLocaleString('en-US')} ر.س (${items.length} مخالفة)`,
    ``,
    `*تفاصيل المخالفات:*`,
  ];

  items.forEach((item, idx) => {
    const cells = buildViolationCellText(item);
    lines.push(
      `${idx + 1}. رقم المخالفة: ${cells.number || 'غير محدد'}`,
      `   التاريخ: ${cells.incident_date || '—'}`,
      `   المبلغ: ${cells.amount ? cells.amount + ' ر.س' : '—'}`,
      `   الوصف: ${cells.description || '—'}`,
      `   الملاحظة: ${cells.notes || 'لا يوجد'}`
    );
  });

  lines.push(``, `يرجى المتابعة وسداد المبالغ المستحقة.`);

  return lines.join('\n');
}

export function SendUnpaidViolationsDialog({ open, onOpenChange, violations }: Props) {
  const [selectedEmpIds, setSelectedEmpIds] = useState<Set<string>>(new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sendingTelegram, setSendingTelegram] = useState(false);

  // Group unpaid violations by employee
  const unpaidByRider = useMemo(() => {
    const map = new Map<string, { employeeName: string; violations: ViolationRecord[] }>();

    violations
      .filter((v) => v.payment_status !== 'paid')
      .forEach((v) => {
        const empId = v.employee_id || 'unknown';
        const empName = v.employee_name || 'مندوب غير محدد';
        if (!map.has(empId)) {
          map.set(empId, { employeeName: empName, violations: [] });
        }
        map.get(empId)!.violations.push(v);
      });

    return Array.from(map.entries()).map(([empId, data]) => ({
      empId,
      employeeName: data.employeeName,
      items: data.violations,
      totalAmount: data.violations.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0),
    }));
  }, [violations]);

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedEmpIds(new Set(unpaidByRider.map((r) => r.empId)));
    } else {
      setSelectedEmpIds(new Set());
    }
  };

  const toggleRider = (empId: string, checked: boolean) => {
    setSelectedEmpIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(empId);
      else next.delete(empId);
      return next;
    });
  };

  const handleCopyNotice = async (empId: string, employeeName: string, items: ViolationRecord[]) => {
    const text = buildRiderUnpaidMessage(employeeName, items);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(empId);
      toast.success('تم نسخ نص الإشعار لحافظة الجهاز');
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast.error('فشل نسخ الإشعار');
    }
  };

  const handleSendWhatsApp = (employeeName: string, items: ViolationRecord[]) => {
    const text = buildRiderUnpaidMessage(employeeName, items);
    const encoded = encodeURIComponent(text);
    window.open(`https://wa.me/?text=${encoded}`, '_blank');
  };

  const handleSendTelegramBroadcast = async () => {
    if (selectedEmpIds.size === 0) {
      toast.error('اختر مندوباً واحداً على الأقل للإرسال');
      return;
    }

    setSendingTelegram(true);
    try {
      const targetRiders = unpaidByRider.filter((r) => selectedEmpIds.has(r.empId));
      let successCount = 0;

      for (const rider of targetRiders) {
        const message = buildRiderUnpaidMessage(rider.employeeName, rider.items);
        try {
          const res = await sendTelegramBroadcast({
            employeeIds: [rider.empId],
            text: message,
          });
          if (res.sent > 0) {
            successCount += res.sent;
          }
        } catch {
          // continue for remaining riders
        }
      }

      if (successCount > 0) {
        toast.success(`تم إرسال إشعارات المخالفات عبر تليجرام إلى ${successCount} مندوب`);
        onOpenChange(false);
      } else {
        toast.error('لم يتم تسليم الإشعارات عبر تليجرام. يرجى التأكد من ربط حسابات المناديب بالبوت');
      }
    } catch {
      toast.error('حدث خطأ أثناء الإرسال عبر تليجرام');
    } finally {
      setSendingTelegram(false);
    }
  };

  const allSelected = unpaidByRider.length > 0 && selectedEmpIds.size === unpaidByRider.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl sm:max-w-2xl max-h-[85vh] flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Send className="text-primary size-5" />
            إرسال إشعارات المخالفات غير المسددة للمناديب
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            تخصيص وإرسال تفاصيل المخالفات المرورية التي لم يتم سدادها مع الملاحظات المدونة للمناديب المعنيين.
          </DialogDescription>
        </DialogHeader>

        {unpaidByRider.length === 0 ? (
          <div className="py-8 text-center text-muted-foreground text-sm flex flex-col items-center gap-2">
            <AlertCircle className="size-8 text-emerald-500 opacity-60" />
            <p className="font-semibold text-foreground">لا توجد مخالفات غير مسددة</p>
            <p className="text-xs">جميع المخالفات المرحلة تم سدادها بالكامل.</p>
          </div>
        ) : (
          <div className="flex flex-col gap-3 overflow-hidden flex-1">
            <div className="flex items-center justify-between border-b pb-2 px-1 text-xs">
              <label className="flex items-center gap-2 font-medium cursor-pointer">
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={(checked) => toggleSelectAll(checked === true)}
                />
                <span>تحديد الكل ({unpaidByRider.length} مندوب)</span>
              </label>
              <span className="text-muted-foreground">
                المحدد: {selectedEmpIds.size} من {unpaidByRider.length}
              </span>
            </div>

            <ScrollArea className="flex-1 max-h-[50vh] pr-2">
              <div className="space-y-3">
                {unpaidByRider.map((rider) => {
                  const isChecked = selectedEmpIds.has(rider.empId);
                  return (
                    <div
                      key={rider.empId}
                      className="rounded-xl border border-border/70 bg-card p-3 shadow-xs space-y-2 transition-colors hover:border-primary/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2.5 cursor-pointer font-semibold text-sm">
                          <Checkbox
                            checked={isChecked}
                            onCheckedChange={(c) => toggleRider(rider.empId, c === true)}
                          />
                          <span>{rider.employeeName}</span>
                        </label>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-destructive bg-destructive/10 px-2 py-0.5 rounded-md">
                            {rider.totalAmount.toLocaleString('en-US')} ر.س ({rider.items.length} مخالفة)
                          </span>

                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs gap-1"
                            title="نسخ نص الإشعار للمندوب"
                            onClick={() => handleCopyNotice(rider.empId, rider.employeeName, rider.items)}
                          >
                            {copiedId === rider.empId ? (
                              <Check className="size-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="size-3.5" />
                            )}
                            <span>نسخ</span>
                          </Button>

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-xs gap-1 text-emerald-600 border-emerald-200 hover:bg-emerald-50"
                            title="مشاركة عبر واتساب"
                            onClick={() => handleSendWhatsApp(rider.employeeName, rider.items)}
                          >
                            <MessageSquare className="size-3.5" />
                            <span>واتساب</span>
                          </Button>
                        </div>
                      </div>

                      {/* Items details breakdown */}
                      <div className="bg-muted/40 rounded-lg p-2 text-xs space-y-1.5 border border-border/40">
                        {rider.items.map((item) => {
                          const cells = buildViolationCellText(item);
                          return (
                            <div key={item.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border/30 last:border-0 pb-1 last:pb-0">
                              <span className="font-mono font-semibold">#{cells.number || item.id.slice(0, 6)}</span>
                              <span className="text-muted-foreground">{cells.incident_date}</span>
                              <span className="font-bold text-foreground">{cells.amount} ر.س</span>
                              {cells.notes && (
                                <span className="text-primary text-[11px] bg-primary/10 px-1.5 py-0.5 rounded-sm">
                                  ملاحظة: {cells.notes}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          </div>
        )}

        <DialogFooter className="flex items-center justify-between sm:justify-between gap-2 border-t pt-3">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            إلغاء
          </Button>

          <Button
            size="sm"
            onClick={handleSendTelegramBroadcast}
            disabled={sendingTelegram || selectedEmpIds.size === 0}
            className="gap-1.5"
          >
            {sendingTelegram ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Send className="size-4" />
            )}
            <span>إرسال الإشعارات عبر تليجرام ({selectedEmpIds.size})</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
