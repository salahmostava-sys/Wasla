import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import type { AlertStats, ResidencyCostCardViewModel } from '../lib/alertsViewModel';
import { AlertsSummaryCards } from './AlertsSummaryCards';

const stats: AlertStats = {
  activeCount: 1_234,
  overdueCount: 12,
  dueWithinWeekCount: 7,
  unassignedCount: 3,
  expiredResidencyCost: 9_600,
  expiredResidencyMissingCostCount: 2,
};

const expiredCard: ResidencyCostCardViewModel = {
  titleKey: 'alertsResidencyCostExpiredTitle',
  cost: 9_600,
  missingCostCount: 2,
  filterType: 'expired_residency_cost',
};

const renderCards = (props: Partial<Parameters<typeof AlertsSummaryCards>[0]> = {}) => render(
  <AlertsSummaryCards
    stats={stats}
    residencyCostCard={expiredCard}
    attentionFilter="all"
    onAttentionFilterChange={() => {}}
    typeFilter="all"
    onTypeFilterToggle={() => {}}
    hasActiveFilters={false}
    {...props}
  />,
);

afterEach(async () => {
  await i18n.changeLanguage('ar');
});

describe('AlertsSummaryCards', () => {
  it('draws each card as a tinted filter tile: no icon, big figure, ring when pressed', () => {
    renderCards({ attentionFilter: 'overdue' });
    for (const card of screen.getAllByRole('button')) {
      expect(card).toHaveClass('summary-tone-card');
      expect(card.querySelector('svg')).toBeNull();
      expect(card.className).not.toMatch(/\bshadow-md\b|\bbg-card\b/);
    }
    expect(screen.getByText('12')).toHaveClass('kpi-value', 'sm:text-[2.375rem]');
  });

  it('shows each stat against its own card, with thousands separators', () => {
    renderCards();

    expect(screen.getByText('1,234')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('9,600.00 ر.س')).toBeInTheDocument();
    expect(screen.getByText('حسب السجل · 2 بدون تكلفة')).toBeInTheDocument();
  });

  it('marks only the active card as pressed', () => {
    renderCards({ attentionFilter: 'overdue' });

    expect(screen.getByRole('button', { name: /متأخرة/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /التنبيهات النشطة/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('toggles a selected attention card back off, but never toggles the all card off', () => {
    const onAttentionFilterChange = vi.fn();

    const { unmount } = renderCards({ attentionFilter: 'overdue', onAttentionFilterChange });
    fireEvent.click(screen.getByRole('button', { name: /متأخرة/ }));
    expect(onAttentionFilterChange).toHaveBeenLastCalledWith('all');
    unmount();

    renderCards({ attentionFilter: 'all', onAttentionFilterChange });
    fireEvent.click(screen.getByRole('button', { name: /التنبيهات النشطة/ }));
    expect(onAttentionFilterChange).toHaveBeenLastCalledWith('all');
  });

  it('selects an unselected attention card', () => {
    const onAttentionFilterChange = vi.fn();
    renderCards({ attentionFilter: 'all', onAttentionFilterChange });

    fireEvent.click(screen.getByRole('button', { name: /غير مسندة/ }));

    expect(onAttentionFilterChange).toHaveBeenCalledWith('unassigned');
  });

  it('applies the filter the cost card actually displays, not a fixed one', () => {
    const onTypeFilterToggle = vi.fn();
    const inRangeCard: ResidencyCostCardViewModel = {
      titleKey: 'alertsResidencyCostInRangeTitle',
      cost: 40_000,
      missingCostCount: 0,
      filterType: 'residency',
    };
    renderCards({ residencyCostCard: inRangeCard, onTypeFilterToggle });

    expect(screen.getByText('تكلفة تجديد الإقامات خلال الفترة')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /تكلفة تجديد الإقامات خلال الفترة/ }));

    expect(onTypeFilterToggle).toHaveBeenCalledWith('residency');
  });

  it('reflects the cost card as pressed only when its own filter is the active one', () => {
    const { unmount } = renderCards({ typeFilter: 'expired_residency_cost' });
    expect(screen.getByRole('button', { name: /تكلفة الإقامات المنتهية/ })).toHaveAttribute('aria-pressed', 'true');
    unmount();

    renderCards({ typeFilter: 'residency' });
    expect(screen.getByRole('button', { name: /تكلفة الإقامات المنتهية/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('says the counts are filter-scoped once filters are on', () => {
    const { unmount } = renderCards({ hasActiveFilters: false });
    expect(screen.getByText('كل الاستحقاقات المفتوحة')).toBeInTheDocument();
    unmount();

    renderCards({ hasActiveFilters: true });
    expect(screen.getByText('ضمن الفلاتر الحالية')).toBeInTheDocument();
  });

  it('translates every card when the language changes', async () => {
    await i18n.changeLanguage('en');
    renderCards();

    expect(screen.getByText('Active alerts')).toBeInTheDocument();
    expect(screen.getByText('Overdue')).toBeInTheDocument();
    expect(screen.getByText('Expired residency cost')).toBeInTheDocument();
    expect(screen.getByText('9,600.00 SAR')).toBeInTheDocument();
  });
});
