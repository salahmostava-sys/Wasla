import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ArchivedSchemePreviewDialog } from './ArchivedSchemePreviewDialog';
import i18n from '@app/i18n';

describe('ArchivedSchemePreviewDialog', () => {
  it('shows all archived tier formulas in English while preserving user names and numeric values', async () => {
    await i18n.changeLanguage('en');
    try {
      render(<ArchivedSchemePreviewDialog open onOpenChange={vi.fn()}
        scheme={{ id: 'scheme-1', name: 'نظام محفوظ', status: 'archived', scheme_type: 'order_based', target_orders: 700, target_bonus: 400 }}
        tiers={[
          { from: 1, to: 300, pricePerOrder: 3, tierType: 'total_multiplier' },
          { from: 301, to: 449, pricePerOrder: 5, tierType: 'per_order_band' },
          { from: 450, to: 470, pricePerOrder: 2500, tierType: 'fixed_amount' },
          { from: 471, to: 9999, pricePerOrder: 2500, tierType: 'base_plus_incremental', incrementalThreshold: 470, incrementalPrice: 5 },
        ]} apps={[{ id: 'app-1', name: 'كيتا', scheme_id: 'scheme-1' }]} snapshotCount={3} />);
      expect(screen.getByRole('dialog')).toHaveAttribute('dir', 'ltr');
      expect(screen.getByRole('heading', { name: 'Preview نظام محفوظ' })).toBeVisible();
      expect(screen.getByText('3 pinned months')).toBeVisible();
      for (const text of ['كيتا', 'Orders × 3 SAR', 'All orders × 5 SAR', '2500 SAR fixed',
        '2500 + (above 470) × 5 SAR', 'From 471 to ∞', 'At 700 orders: 400 SAR bonus']) {
        expect(screen.getByText(text)).toBeVisible();
      }
      expect(screen.queryByRole('button', { name: /restore/i })).not.toBeInTheDocument();
    } finally { await i18n.changeLanguage('ar'); }
  });
  it('shows the archived scheme details without restoring it', () => {
    render(
      <ArchivedSchemePreviewDialog
        open
        onOpenChange={vi.fn()}
        scheme={{ id: 'scheme-1', name: 'سكيمـا كيتا', status: 'archived', scheme_type: 'order_based', target_orders: 500, target_bonus: 250 }}
        tiers={[{ from: 1, to: 300, pricePerOrder: 3, tierType: 'total_multiplier' }]}
        apps={[{ id: 'app-1', name: 'كيتا', scheme_id: 'scheme-1' }]}
        snapshotCount={3}
      />,
    );

    expect(screen.getByRole('heading', { name: 'معاينة سكيمـا كيتا' })).toBeInTheDocument();
    expect(screen.getByText('من 1 إلى 300')).toBeInTheDocument();
    expect(screen.getByText('كيتا')).toBeInTheDocument();
    expect(screen.getByText('3 أشهر مثبتة')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /استعادة/ })).not.toBeInTheDocument();
  });

  it('summarises an hours scheme in hours, without an orders target', () => {
    render(
      <ArchivedSchemePreviewDialog
        open
        onOpenChange={vi.fn()}
        scheme={{
          id: 'scheme-h', name: 'أمازون ساعات', status: 'archived', scheme_type: 'hours_target',
          contract_rule: { targetSalary: 2100, extraRate: 8, shortfallMode: 'hourly', shortfallRate: 6 },
        }}
        tiers={[]}
        apps={[]}
        snapshotCount={0}
      />,
    );

    expect(screen.getByText('راتب مقابل ساعات الدوام')).toBeInTheDocument();
    expect(screen.getByText('سعر الساعة بعد التارجت')).toBeInTheDocument();
    expect(screen.getByText('سعر الساعة تحت التارجت')).toBeInTheDocument();
    expect(screen.getByText('6 ر.س')).toBeInTheDocument();
    expect(screen.queryByText('عدد الطلبات المستهدف')).toBeNull();
  });
});
