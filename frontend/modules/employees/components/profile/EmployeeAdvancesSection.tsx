import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StickyNote } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { TableScrollRegion } from '@shared/components/ui/table-scroll-region';
import { formatCurrency } from '@shared/lib/formatters';
import { EMPTY_DATA_PLACEHOLDER } from '@modules/employees/lib/employeeColumns';
import type { Advance } from './employeeProfile.types';
import {
  advanceStatusLabel,
  advanceStatusStyle,
  installmentStatusLabel,
  installmentStatusStyle,
} from './employeeProfile.utils';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';
import { useTl } from '@app/i18n/literals';

interface EmployeeAdvancesSectionProps {
  advances: Advance[];
  loading: boolean;
}

function paidAdvanceAmount(advance: Advance) {
  return (advance.advance_installments ?? [])
    .filter((installment) => installment.status === 'deducted')
    .reduce((sum, installment) => sum + installment.amount, 0);
}

export function EmployeeAdvancesSection({ advances, loading }: Readonly<EmployeeAdvancesSectionProps>) {
  const tl = useTl();
  const { t } = useTranslation();
  const [expandedAdvanceId, setExpandedAdvanceId] = useState<string | null>(null);

  return (
    <section
      className="rounded-2xl border border-border/50 bg-card p-4 shadow-sm sm:p-6"
      aria-labelledby="employee-advances-heading"
    >
      <h3 id="employee-advances-heading" className="mb-5 font-semibold text-foreground">{t('advances')}</h3>
      {loading && <p className="text-sm text-muted-foreground" role="status">{t('loading')}</p>}
      {!loading && advances.length === 0 && <TableStatusPanel status="empty" title={tl('لا توجد سلف مسجلة')} description={tl('السلف التي تُسجَّل لهذا الموظف من صفحة السلف تظهر هنا مع أقساطها.')} className="min-h-32 py-6" />}
      {!loading && advances.length > 0 && (
        <div className="space-y-3">
          {advances.map((advance) => {
            const paid = paidAdvanceAmount(advance);
            const remaining = Math.max(advance.amount - paid, 0);
            const isExpanded = expandedAdvanceId === advance.id;
            const installments = advance.advance_installments ?? [];

            return (
              <article key={advance.id} className="overflow-hidden rounded-lg border border-border/50">
                <Button
                  variant="ghost"
                  type="button"
                  className="h-auto w-full justify-start rounded-none bg-muted/20 p-4 text-start hover:bg-muted/40"
                  onClick={() => setExpandedAdvanceId(isExpanded ? null : advance.id)}
                  aria-expanded={isExpanded}
                  aria-controls={`advance-installments-${advance.id}`}
                >
                  <div className="w-full">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-medium text-foreground">{formatCurrency(advance.amount)}</p>
                        <p className="text-sm text-muted-foreground">
                          {tl('قسط شهري: {{monthly_amount}} · تاريخ الصرف: {{disbursement_date}}', { monthly_amount: formatCurrency(advance.monthly_amount), disbursement_date: advance.disbursement_date })}
                        </p>
                      </div>
                      <span className={advanceStatusStyle[advance.status] || 'badge-info'}>
                        {advanceStatusLabel[advance.status] || advance.status}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {tl('مدفوع: {{paid}} — متبقي: {{remaining}}', { paid: formatCurrency(paid), remaining: formatCurrency(remaining) })}
                    </p>
                    {advance.note && (
                      <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                        <StickyNote size={11} aria-hidden /> {advance.note}
                      </p>
                    )}
                  </div>
                </Button>
                {isExpanded && installments.length > 0 && (
                  <TableScrollRegion
                    id={`advance-installments-${advance.id}`}
                    ariaLabel={tl('أقساط سلفة {{amount}}', { amount: formatCurrency(advance.amount) })}
                    className="rounded-none border-x-0 border-b-0 shadow-none"
                  >
                    <table className="data-table data-table-compact w-full text-xs">
                      <thead>
                        <tr>
                          <th scope="col">{tl('الشهر')}</th>
                          <th scope="col">{tl('المبلغ')}</th>
                          <th scope="col">{tl('الحالة')}</th>
                          <th scope="col">{tl('تاريخ الخصم')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {installments.map((installment) => (
                          <tr key={installment.id}>
                            <td className="font-mono">{installment.month_year}</td>
                            <td className="data-table-numeric">{formatCurrency(installment.amount)}</td>
                            <td>
                              <span className={installmentStatusStyle[installment.status] ?? ''}>
                                {installmentStatusLabel[installment.status] || installment.status}
                              </span>
                            </td>
                            <td className="font-mono text-muted-foreground">
                              {installment.deducted_at
                                ? installment.deducted_at.slice(0, 10)
                                : EMPTY_DATA_PLACEHOLDER}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableScrollRegion>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
