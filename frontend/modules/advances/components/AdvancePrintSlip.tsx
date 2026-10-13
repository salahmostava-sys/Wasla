import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import { Printer } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { formatCurrency } from '@shared/lib/formatters';
import { printInIframe } from '@shared/lib/printing';
import type { PrintSlipProps } from '../types/advance.types';
import { advanceTransactionRows } from '../lib/advanceTransactions';

export function PrintSlip({ employeeName, nationalId, totalDebt, totalPaid, remaining, advances, onClose }: Readonly<PrintSlipProps>) {
  const { t, i18n } = useTranslation();
  const printRef = useRef<HTMLDivElement>(null);
  const installments = advanceTransactionRows(advances);

  const handlePrint = () => {
    const content = printRef.current;
    if (!content) return;
    printInIframe({
      title: t('advancePrintDocumentTitle', { name: employeeName }),
      css: `
        body { font-family: 'Tajawal', 'IBM Plex Sans Arabic', sans-serif; padding: 20px; direction: ${i18n.dir()}; }
        table { width: 100%; border-collapse: collapse; margin-top: 12px; }
        th { background: #f3f4f6; padding: 8px; font-size: 12px; border: 1px solid #d1d5db; }
        td { padding: 7px 8px; font-size: 12px; border: 1px solid #e5e7eb; }
        .header { border-bottom: 2px solid #1f54ad; padding-bottom: 12px; margin-bottom: 16px; }
        .stat { display: inline-block; margin-left: 20px; font-size: 13px; }
        .stat-val { font-weight: bold; font-size: 16px; }
        .red { color: #ba1a1a; } .green { color: #16805d; } .blue { color: #1f54ad; }
        @media print { button { display: none; } }
      `,
      render: (document) => {
        document.documentElement.lang = i18n.resolvedLanguage ?? 'ar';
        document.documentElement.dir = i18n.dir();
        document.body.appendChild(content.cloneNode(true));
      },
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="advances-dialog max-h-[90vh] max-w-3xl overflow-y-auto" dir={i18n.dir()}>
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Printer size={18} /> {t('advancePrintTitle')}</DialogTitle></DialogHeader>
        <div ref={printRef}>
          <div className="header">
            <h2 style={{ margin: 0, fontSize: 18 }}>{t('advanceStatementTitle')}</h2>
            <p style={{ margin: '4px 0 0', color: '#061735', fontSize: 13 }}>{t('advancePrintDate')} {format(new Date(), 'yyyy-MM-dd')}</p>
          </div>
          <div className="mb-3">
            <p><strong>{t('name')}:</strong> {employeeName}</p>
            <p><strong>{t('advanceResidencyNumber')}:</strong> {nationalId}</p>
          </div>
          <div style={{ display: 'flex', gap: 24, marginBottom: 16 }}>
            <div className="stat"><div className="stat-val blue">{formatCurrency(totalDebt, t('currencySar'))}</div><div>{t('advanceTotalDebt')}</div></div>
            <div className="stat"><div className="stat-val green">{formatCurrency(totalPaid, t('currencySar'))}</div><div>{t('advanceTotalPaid')}</div></div>
            <div className="stat"><div className={`stat-val ${remaining > 0 ? 'red' : 'green'}`}>{formatCurrency(remaining, t('currencySar'))}</div><div>{t('advanceRemaining')}</div></div>
          </div>
          <table>
            <thead><tr><th>#</th><th>{t('month')}</th><th>{t('advanceDate')}</th><th>{t('advanceAmountColumn')}</th><th>{t('advancePaid')}</th><th>{t('status')}</th><th>{t('notes')}</th></tr></thead>
            <tbody>
              {installments.map((installment, index) => (
                <tr key={installment.id}>
                  <td>{index + 1}</td>
                  <td dir="ltr">{installment.month_year}</td>
                  <td>{installment.advanceDate}</td>
                  <td>{formatCurrency(installment.advanceTotal, t('currencySar'))}</td>
                  <td>{installment.status === 'deducted' ? formatCurrency(installment.amount, t('currencySar')) : '—'}</td>
                  <td>{t(`advanceInstallmentStatus_${installment.status}`)}</td>
                  <td>{installment.notes || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <DialogFooter className="mt-4 gap-2">
          <Button variant="outline" onClick={onClose}>{t('close')}</Button>
          <Button onClick={handlePrint} className="gap-2"><Printer size={14} /> {t('print')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
