import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ReactAriaRootProvider } from '@app/providers/ReactAriaProvider';
import { SchemeFormModal } from './SchemeFormModal';
import type { Scheme, Tier } from '@modules/salaries/types/scheme.ui.types';

/**
 * Reproduces the crash that took the whole schemes page down:
 * "Cannot read properties of undefined (reading 'tierType')".
 *
 * `fields` (useFieldArray) and the watched tiers (useWatch) are two subscriptions
 * that can land a render apart — removing a tier leaves the watched array one
 * element short while the row list is still built from the longer `fields`. Mocking
 * useWatch to lag by one makes that window deterministic; without the fallback in
 * the row renderer, rendering throws instead of returning an element.
 */
vi.mock('react-hook-form', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-hook-form')>();
  return {
    ...actual,
    useWatch: (options: { name?: string }) => {
      const value: unknown = actual.useWatch(options as never);
      if (options?.name === 'tiers' && Array.isArray(value) && value.length > 0) return value.slice(0, -1);
      return value;
    },
  };
});

vi.mock('@shared/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
const { updateScheme, deleteSchemeTiers } = vi.hoisted(() => ({
  updateScheme: vi.fn().mockResolvedValue(undefined),
  deleteSchemeTiers: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@services/salarySchemeService', () => ({ salarySchemeService: { updateScheme, deleteSchemeTiers } }));
vi.mock('@services/appService', () => ({ appService: {} }));

const scheme: Scheme = {
  id: 'scheme-1',
  name: 'سكيمة الطلبات',
  scheme_type: 'order_based',
  monthly_amount: null,
  status: 'active',
};

const tiers: Tier[] = [
  { from: 1, to: 300, pricePerOrder: 3, tierType: 'per_order_band' },
  { from: 301, to: 500, pricePerOrder: 4, tierType: 'per_order_band' },
];

describe('SchemeFormModal', () => {
  it('previews and saves a revenue share without adding a legacy target bonus', async () => {
    const contractRule = { platformRate: 10, shareMode: 'percentage', companyShare: 15 } as const;
    const onSuccess = vi.fn();
    render(
      <MemoryRouter>
        <ReactAriaRootProvider>
          <SchemeFormModal open onOpenChange={vi.fn()}
            editing={{ ...scheme, scheme_type: 'revenue_share', contract_rule: contractRule }}
            initialTiers={[]} apps={[]} onSuccess={onSuccess} />
        </ReactAriaRootProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('status')).toHaveTextContent('3,400');
    fireEvent.click(screen.getByRole('button', { name: 'حفظ التعديلات' }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
    expect(updateScheme).toHaveBeenCalledWith(scheme.id, expect.objectContaining({
      scheme_type: 'revenue_share',
      contract_rule: contractRule,
      target_orders: null,
      target_bonus: null,
    }));
  });

  it('renders every tier row even when the watched tiers lag behind the field array', () => {
    render(
      <MemoryRouter>
        <ReactAriaRootProvider>
          <SchemeFormModal
            open
            onOpenChange={vi.fn()}
            editing={scheme}
            initialTiers={tiers}
            apps={[]}
            onSuccess={vi.fn()}
          />
        </ReactAriaRootProvider>
      </MemoryRouter>,
    );

    // Both rows survive: the last one falls back to the field's own values for the
    // frame the two subscriptions disagree, rather than throwing on undefined.
    expect(screen.getAllByLabelText('إزالة الشريحة')).toHaveLength(tiers.length);
  });
});
