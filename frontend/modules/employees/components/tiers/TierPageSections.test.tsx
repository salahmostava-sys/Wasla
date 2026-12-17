import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import type { Employee, TierRow } from '@modules/employees/types/tier.types';
import {
  AbscondedTierBanner,
  TierEmptyState,
  TierStats,
  formatRenewalDateLabel,
} from './TierPageSections';

function tier(id: string, overrides: Partial<TierRow> = {}): TierRow {
  return {
    id,
    sim_number: id,
    employee_id: '',
    package_type: '',
    renewal_date: '2027-03-07',
    delivery_status: 'delivered',
    app_ids: [],
    notes: null,
    created_at: '2026-08-01T00:00:00Z',
    ...overrides,
  };
}

const employees: Employee[] = [
  { id: 'emp-1', name: 'أحمد علي', sponsorship_status: 'active' },
  { id: 'emp-abs', name: 'مندوب هارب', sponsorship_status: 'absconded' },
];

describe('tier page sections', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ar');
  });

  it('offers filter reset only when filters caused the empty result', () => {
    const onResetFilters = vi.fn();
    const { rerender } = render(
      <TierEmptyState hasActiveFilters onResetFilters={onResetFilters} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'مسح الفلاتر' }));
    expect(onResetFilters).toHaveBeenCalledOnce();

    rerender(<TierEmptyState hasActiveFilters={false} onResetFilters={onResetFilters} />);
    expect(screen.getByText('لا توجد اتصالات مسجلة')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'مسح الفلاتر' })).not.toBeInTheDocument();
  });

  it('summarizes total, delivered, absconded, and next renewal KPIs with numeric typography', () => {
    render(
      <TierStats
        referenceDate={new Date('2026-08-08T12:00:00Z')}
        employees={employees}
        tiers={[
          tier('0520246813', { employee_id: 'emp-1', delivery_status: 'delivered', renewal_date: '2027-03-07' }),
          tier('0521480878', { employee_id: 'emp-abs', delivery_status: 'delivered', renewal_date: '2027-03-07' }),
          tier('0521727691', { employee_id: '', delivery_status: 'not_delivered', renewal_date: '2027-05-01' }),
        ]}
      />,
    );

    const totalValue = screen.getByText('إجمالي الشرائح').nextElementSibling;
    const deliveredValue = screen.getByText('مسلّمة').nextElementSibling;
    const abscondedValue = screen.getByText('لهاربين').nextElementSibling;
    const renewalValue = screen.getByText('التجديد القادم').nextElementSibling;

    expect(totalValue).toHaveTextContent('3');
    expect(deliveredValue).toHaveTextContent('2');
    expect(abscondedValue).toHaveTextContent('1');
    expect(abscondedValue?.className).toContain('text-destructive');
    expect(renewalValue).toHaveTextContent(formatRenewalDateLabel('2027-03-07', 'ar'));
    expect(screen.getByText('2 خطاً — راجع غير المستخدم')).toBeInTheDocument();

    for (const element of [totalValue, deliveredValue, abscondedValue, renewalValue]) {
      expect(element).toHaveClass('kpi-value');
    }
  });

  it('toggles status filters interactively when clicking KPI cards', () => {
    const onStatusFilterChange = vi.fn();
    render(
      <TierStats
        referenceDate={new Date('2026-08-08T12:00:00Z')}
        employees={employees}
        statusFilter="delivered"
        onStatusFilterChange={onStatusFilterChange}
        tiers={[
          tier('0520246813', { employee_id: 'emp-1', delivery_status: 'delivered' }),
          tier('0521480878', { employee_id: 'emp-abs', delivery_status: 'delivered' }),
        ]}
      />,
    );

    const deliveredButton = screen.getByRole('button', { name: /مسلّمة/ });
    const abscondedButton = screen.getByRole('button', { name: /لهاربين/ });
    expect(deliveredButton).toHaveAttribute('aria-pressed', 'true');
    expect(abscondedButton).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(abscondedButton);
    expect(onStatusFilterChange).toHaveBeenCalledWith('absconded');

    fireEvent.click(deliveredButton);
    expect(onStatusFilterChange).toHaveBeenCalledWith('all');
  });

  it('renders the warm absconded renewal warning banner and wires review/dismiss actions', () => {
    const onReview = vi.fn();
    const onDismiss = vi.fn();
    const formattedDate = formatRenewalDateLabel('2027-03-07', 'ar');

    render(
      <AbscondedTierBanner
        count={6}
        nextRenewalDate="2027-03-07"
        onReview={onReview}
        onDismiss={onDismiss}
      />,
    );

    const banner = screen.getByRole('status');
    expect(banner).toHaveTextContent(`تنبيه: 6 شرائح مع مناديب هاربين — استرجعها أو أوقفها قبل التجديد في ${formattedDate}.`);

    fireEvent.click(screen.getByRole('button', { name: 'مراجعة' }));
    fireEvent.click(screen.getByRole('button', { name: 'لاحقاً' }));
    expect(onReview).toHaveBeenCalledOnce();
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
