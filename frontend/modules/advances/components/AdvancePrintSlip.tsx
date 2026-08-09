import { useRef } from 'react';
import { format } from 'date-fns';
import { Printer } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { formatCurrency } from '@shared/lib/formatters';
import { printInIframe } from '@shared/lib/printing';
import type { Installment, PrintSlipProps } from '../types/advance.types';

function installmentStatusLabel(status: Installment['status']): string {
  if (status === 'deducted') return 'مخصوم';
  if (status === 'pending') return 'معلّق';
  return 'مؤجل';
}

export function PrintSlip({ employeeName, nationalId, totalDebt, totalPaid, remaining, advances, onClose }: Readonly<PrintSlipProps>) {
  const printRef = useRef<HTMLDivElement>(null);
  const installments = advances.flatMap((advance) =>
    (advance.advance_installments || []).map((installment) => ({
      ...installment,
      advanceDate: advance.disbursement_date,
      advanceTotal: advance.amount,
    })),
  ).sort((first, second) => first.month_year.localeCompare(second.month_year));

  const handlePrint = () => {
    const content = printRef.current;
    if (!content) return;
    printInIframe({
      title: `سلف - ${employeeName}`,
      css: `
        body { font-family: 'IBM Plex Sans Arabic', 'Tajawal', Arial, sans-serif; padding: 20px; direction: rtl; }
        table { width: 100%; border-collapse: collapse; margin-top: 12px; }
        th { background: #f3f4f6; padding: 8px; font-size: 12px; border: 1px solid #d1d5db; }
        td { padding: 7px 8px; font-size: 12px; border: 1px solid #e5e7eb; }
        .header { border-bottom: 2px solid #1f54ad; padding-bottom: 12px; margin-bottom: 16px; }
        .stat { display: inline-block; margin-left: 20px; font-size: 13px; }
        .stat-val { font-weight: bold; font-size: 16px; }
        .red { color: #ba1a1a; } .green { color: #16805d; } .blue { color: #1f54ad; }
        @media print { button { display: none; } }
      `,
      render: (document) => { document.body.appendChild(content.cloneNode(true)); },
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto" dir="rtl">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Printer size={18} /> طباعة كشف السلف</DialogTitle></DialogHeader>
        <div ref={printRef}>
          <div className="header">
            <h2 style={{ margin: 0, fontSize: 18 }}>كشف سلف المندوب</h2>
            <p style={{ margin: '4px 0 0', color: '#061735', fontSize: 13 }}>تاريخ الطباعة: {format(new Date(), 'yyyy-MM-dd')}</p>
          </div>
          <div className="mb-3">
            <p><strong>الاسم:</strong> {employeeName}</p>
            <p><strong>رقم الإقامة:</strong> {nationalId}</p>
          </div>
          <div style={{ display: 'flex', gap: 24, marginBottom: 16 }}>
            <div className="stat"><div className="stat-val blue">{formatCurrency(totalDebt)}</div><div>إجمالي المديونية</div></div>
            <div className="stat"><div className="stat-val green">{formatCurrency(totalPaid)}</div><div>إجمالي المسدّد</div></div>
            <div className="stat"><div className={`stat-val ${remaining > 0 ? 'red' : 'green'}`}>{formatCurrency(remaining)}</div><div>المتبقي</div></div>
          </div>
          <table>
            <thead><tr><th>#</th><th>الشهر</th><th>تاريخ السلفة</th><th>مبلغ السلفة</th><th>المسدّد</th><th>الحالة</th><th>ملاحظات</th></tr></thead>
            <tbody>
              {installments.map((installment, index) => (
                <tr key={installment.id}>
                  <td>{index + 1}</td>
                  <td dir="ltr">{installment.month_year}</td>
                  <td>{installment.advanceDate}</td>
                  <td>{formatCurrency(installment.advanceTotal)}</td>
                  <td>{installment.status === 'deducted' ? formatCurrency(installment.amount) : '—'}</td>
                  <td>{installmentStatusLabel(installment.status)}</td>
                  <td>{installment.notes || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <DialogFooter className="mt-4 gap-2">
          <Button variant="outline" onClick={onClose}>إغلاق</Button>
          <Button onClick={handlePrint} className="gap-2"><Printer size={14} /> طباعة</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
