import { Banknote, CircleCheck, WalletCards } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { SummaryMetricCard } from '@shared/components/SummaryMetricCard';
import { formatCurrency } from '@shared/lib/formatters';

export function AdvanceTransactionSummary({
  totalDebt,
  totalPaid,
  remaining,
}: Readonly<{
  totalDebt: number;
  totalPaid: number;
  remaining: number;
}>) {
  const { t } = useTranslation();
  return (
    <div className="mb-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
      <SummaryMetricCard
        icon={Banknote}
        label={t('advanceTotalDebt')}
        value={formatCurrency(totalDebt, t('currencySar'))}
        tone="info"
      />
      <SummaryMetricCard
        icon={CircleCheck}
        label={t('advanceTotalPaid')}
        value={formatCurrency(totalPaid, t('currencySar'))}
        tone="success"
      />
      <SummaryMetricCard
        icon={WalletCards}
        label={t('advanceRemaining')}
        value={formatCurrency(remaining, t('currencySar'))}
        tone={remaining > 0 ? 'destructive' : 'success'}
      />
    </div>
  );
}
