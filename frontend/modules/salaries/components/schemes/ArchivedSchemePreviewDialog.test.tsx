import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ArchivedSchemePreviewDialog } from './ArchivedSchemePreviewDialog';

describe('ArchivedSchemePreviewDialog', () => {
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
});
