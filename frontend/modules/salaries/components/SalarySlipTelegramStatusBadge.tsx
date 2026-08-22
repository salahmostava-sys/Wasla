import { Badge } from '@shared/components/ui/badge';
import { cn } from '@shared/lib/utils';
import type { SalarySlipPayrollDeliveryStatus } from '@services/telegramService';
import { useTranslation } from 'react-i18next';

const STATUS_LABEL_KEY: Record<SalarySlipPayrollDeliveryStatus, string> = {
  not_linked: 'salarySlipTelegramNotLinked',
  not_sent: 'salarySlipTelegramNotSent',
  sending: 'salarySlipTelegramSending',
  sent: 'salarySlipTelegramSent',
  failed: 'salarySlipTelegramFailed',
};

const STATUS_CLASS: Record<SalarySlipPayrollDeliveryStatus, string> = {
  not_linked: 'border-muted-foreground/25 bg-muted text-muted-foreground',
  not_sent: 'border-info/30 bg-info/10 text-info',
  sending: 'border-warning/30 bg-warning/10 text-warning',
  sent: 'border-success/30 bg-success/10 text-success',
  failed: 'border-destructive/30 bg-destructive/10 text-destructive',
};

export function SalarySlipTelegramStatusBadge({
  status,
  className,
}: Readonly<{ status?: SalarySlipPayrollDeliveryStatus; className?: string }>) {
  const { t } = useTranslation();
  if (!status) return null;
  const label = t(STATUS_LABEL_KEY[status]);
  return (
    <Badge
      variant="outline"
      className={cn('h-6 whitespace-nowrap px-1.5 text-[10px]', STATUS_CLASS[status], className)}
      aria-label={t('salarySlipTelegramStatusLabel', { status: label })}
    >
      {label}
    </Badge>
  );
}
