import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { format } from 'date-fns';
import { Printer } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { formatCurrency } from '@shared/lib/formatters';
import { printInIframe } from '@shared/lib/printing';
import type { PrintSlipProps } from '../types/advance.types';
import { advanceTransactionRows, type AdvanceTransactionRow } from '../lib/advanceTransactions';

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
        body { font-family: 'Noto Sans Arabic', sans-serif; padding: 20px; direction: ${i18n.dir()}; }
        table { width: 100%; border-collapse: collapse; margin-top: 12px; }
        th { background: #f3f4f6; padding: 8px; font-size: 12px; border: 1px solid #d1d5db; }
        td { padding: 7px 8px; font-size: 12px; border: 1px solid #e5e7eb; }
        .header { border-bottom: 2px solid #1e40af; padding-bottom: 12px; margin-bottom: 16px; }
        .stat { display: inline-block; margin-left: 20px; font-size: 13px; }
        .stat-val { font-weight: bold; font-size: 16px; }
        .red { color: #dc2626; } .green { color: #1e9e5a; } .blue { color: #1e40af; }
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
        <SlipDialogTitle />
        {/*
          This div is cloned as-is into the print iframe (`handlePrint`), which carries
          its own `header`/`stat`/`stat-val`/`red`/`green`/`blue` CSS injected only into
          that iframe's document — so the on-screen dialog never saw any of it and
          rendered as bare, unstyled HTML. The classNames below stay, so the print
          clone still matches them; the Tailwind classes alongside are what the dialog
          itself renders with, and never reach the print document (its stylesheet is
          the separate `css` string above, not the app's build).
        */}
        <div ref={printRef}>
          <SlipStatement
            employeeName={employeeName}
            nationalId={nationalId}
            totalDebt={totalDebt}
            totalPaid={totalPaid}
            remaining={remaining}
            installments={installments}
          />
        </div>
        <SlipFooter onClose={onClose} onPrint={handlePrint} />
      </DialogContent>
    </Dialog>
  );
}

function SlipDialogTitle() {
  const { t } = useTranslation();
  return (
    <DialogHeader>
      <DialogTitle className="flex items-center gap-2"><Printer size={18} /> {t('advancePrintTitle')}</DialogTitle>
    </DialogHeader>
  );
}

function SlipFooter({ onClose, onPrint }: Readonly<{ onClose: () => void; onPrint: () => void }>) {
  const { t } = useTranslation();
  return (
    <DialogFooter className="mt-4 gap-2">
      <Button variant="outline" onClick={onClose}>{t('close')}</Button>
      <Button onClick={onPrint} className="gap-2"><Printer size={14} /> {t('print')}</Button>
    </DialogFooter>
  );
}

type SlipStatementProps = Readonly<Omit<PrintSlipProps, 'advances' | 'onClose'> & {
  installments: readonly AdvanceTransactionRow[];
}>;

function SlipStatement({ employeeName, nationalId, totalDebt, totalPaid, remaining, installments }: SlipStatementProps) {
  const { t } = useTranslation();
  return (
    <>
      <div className="header border-b-2 border-primary pb-3 mb-4">
        <h2 className="m-0 text-lg font-semibold text-foreground">{t('advanceStatementTitle')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t('advancePrintDate')} {format(new Date(), 'yyyy-MM-dd')}</p>
      </div>
      <div className="mb-4 space-y-1 text-sm">
        <p><strong className="font-semibold">{t('name')}:</strong> {employeeName}</p>
        <p><strong className="font-semibold">{t('advanceResidencyNumber')}:</strong> {nationalId}</p>
      </div>
      <div className="mb-4 flex flex-wrap gap-6">
        <SlipStat tone="blue text-primary" value={totalDebt} label={t('advanceTotalDebt')} />
        <SlipStat tone="green text-success" value={totalPaid} label={t('advanceTotalPaid')} />
        <SlipStat tone={remaining > 0 ? 'red text-destructive' : 'green text-success'} value={remaining} label={t('advanceRemaining')} />
      </div>
      <SlipInstallmentsTable installments={installments} />
    </>
  );
}

/** `tone` carries both the print stylesheet's colour class and the on-screen one. */
function SlipStat({ tone, value, label }: Readonly<{ tone: string; value: number; label: string }>) {
  const { t } = useTranslation();
  return (
    <div className="stat">
      <div className={`stat-val ${tone} text-lg font-bold`}>{formatCurrency(value, t('currencySar'))}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

function SlipInstallmentsTable({ installments }: Readonly<{ installments: readonly AdvanceTransactionRow[] }>) {
  const { t } = useTranslation();
  return (
    <div className="data-table-wrapper">
            <table className="data-table w-full">
        <SlipTableHead />
        <tbody>
          {installments.length === 0 ? (
            <tr><td colSpan={7} className="py-6 text-center text-sm text-muted-foreground">{t('advanceNoTransactions')}</td></tr>
          ) : installments.map((installment, index) => (
            <SlipInstallmentRow key={installment.id} installment={installment} index={index} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SlipTableHead() {
  const { t } = useTranslation();
  return (
    <thead><tr><th>#</th><th>{t('month')}</th><th>{t('advanceDate')}</th><th>{t('advanceAmountColumn')}</th><th>{t('advancePaid')}</th><th>{t('status')}</th><th>{t('notes')}</th></tr></thead>
  );
}

function SlipInstallmentRow({ installment, index }: Readonly<{ installment: AdvanceTransactionRow; index: number }>) {
  const { t } = useTranslation();
  return (
    <tr>
      <td className="data-table-numeric">{index + 1}</td>
      <td><span dir="ltr">{installment.month_year}</span></td>
      <td>{installment.advanceDate}</td>
      <td className="data-table-numeric">{formatCurrency(installment.advanceTotal, t('currencySar'))}</td>
      <td className="data-table-numeric">{installment.status === 'deducted' ? formatCurrency(installment.amount, t('currencySar')) : '—'}</td>
      <td>{t(`advanceInstallmentStatus_${installment.status}`)}</td>
      <td>{installment.notes || '—'}</td>
    </tr>
  );
}
