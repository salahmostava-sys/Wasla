import { Bike, DollarSign, ExternalLink, HandCoins, ShoppingBag } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

type EmployeeOperationsNavProps = Readonly<{
  employeeName: string;
  activeTab: string;
}>;

const operationByTab = {
  orders: { path: '/orders?tab=grid', labelKey: 'openOrdersPage', icon: ShoppingBag },
  salaries: { path: '/salaries', labelKey: 'openSalariesPage', icon: DollarSign },
  advances: { path: '/advances', labelKey: 'openAdvancesPage', icon: HandCoins },
} as const;

const vehicleAssignmentOperation = {
  path: '/vehicle-assignment',
  labelKey: 'custody',
  icon: Bike,
} as const;

export function EmployeeOperationsNav({ employeeName, activeTab }: EmployeeOperationsNavProps) {
  const { t } = useTranslation();
  const activeOperation = operationByTab[activeTab as keyof typeof operationByTab];
  const operations = activeOperation
    ? [activeOperation, vehicleAssignmentOperation]
    : [vehicleAssignmentOperation];

  return (
    <nav className="flex flex-wrap items-center gap-1" aria-label={t('employeeRelatedActions')}>
      {operations.map(({ path, labelKey, icon: Icon }) => {
        const separator = path.includes('?') ? '&' : '?';
        const destination = `${path}${separator}search=${encodeURIComponent(employeeName)}`;
        return (
          <Link
            to={destination}
            key={path}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--ds-field-border)] bg-[var(--ds-field-bg)] px-3 text-sm font-bold text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary sm:min-h-8"
          >
            <Icon size={14} />
            {t(labelKey)}
            <ExternalLink size={12} />
          </Link>
        );
      })}
    </nav>
  );
}
