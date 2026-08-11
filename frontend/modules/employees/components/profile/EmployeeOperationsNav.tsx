import { Bike, DollarSign, ExternalLink, HandCoins, ShoppingBag } from 'lucide-react';
import { Link } from 'react-router-dom';

type EmployeeOperationsNavProps = Readonly<{
  employeeName: string;
  activeTab: string;
}>;

const operationByTab = {
  orders: { path: '/orders?tab=grid', label: 'فتح صفحة الطلبات', icon: ShoppingBag },
  salaries: { path: '/salaries', label: 'فتح صفحة الرواتب', icon: DollarSign },
  advances: { path: '/advances', label: 'فتح صفحة السلف', icon: HandCoins },
} as const;

const vehicleAssignmentOperation = {
  path: '/vehicle-assignment',
  label: 'العهدة',
  icon: Bike,
} as const;

export function EmployeeOperationsNav({ employeeName, activeTab }: EmployeeOperationsNavProps) {
  const activeOperation = operationByTab[activeTab as keyof typeof operationByTab];
  const operations = activeOperation
    ? [activeOperation, vehicleAssignmentOperation]
    : [vehicleAssignmentOperation];

  return (
    <nav className="flex flex-wrap items-center gap-1" aria-label="إجراءات الموظف المرتبطة بالتبويب">
      {operations.map(({ path, label, icon: Icon }) => {
        const separator = path.includes('?') ? '&' : '?';
        const destination = `${path}${separator}search=${encodeURIComponent(employeeName)}`;
        return (
          <Link
            to={destination}
            key={path}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--ds-field-border)] bg-[var(--ds-field-bg)] px-3 text-sm font-bold text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Icon size={14} />
            {label}
            <ExternalLink size={12} />
          </Link>
        );
      })}
    </nav>
  );
}
