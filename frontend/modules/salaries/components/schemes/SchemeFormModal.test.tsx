import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
const { lagState, updateScheme, createScheme, deleteSchemeTiers, insertSchemeTiers } = vi.hoisted(() => ({
  lagState: { enabled: false },
  updateScheme: vi.fn().mockResolvedValue(undefined),
  createScheme: vi.fn().mockResolvedValue({ id: 'new-scheme-1' }),
  deleteSchemeTiers: vi.fn().mockResolvedValue(undefined),
  insertSchemeTiers: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('react-hook-form', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-hook-form')>();
  return {
    ...actual,
    useWatch: (options: { name?: string }) => {
      const value: unknown = actual.useWatch(options as never);
      if (lagState.enabled && options?.name === 'tiers' && Array.isArray(value) && value.length > 0) {
        return value.slice(0, -1);
      }
      return value;
    },
  };
});

vi.mock('@shared/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@services/salarySchemeService', () => ({
  salarySchemeService: { updateScheme, createScheme, deleteSchemeTiers, insertSchemeTiers },
}));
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
  beforeEach(() => {
    lagState.enabled = false;
    vi.clearAllMocks();
  });

  it('previews and saves a revenue share without inserting tiers or adding a legacy target bonus', async () => {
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
    fireEvent.change(screen.getByLabelText('عدد الطلبات للمعاينة'), { target: { value: '' } });
    expect(screen.getByRole('status')).toHaveTextContent('0');
    expect(screen.getByRole('status')).not.toHaveTextContent('NaN');

    fireEvent.click(screen.getByRole('button', { name: 'حفظ التعديلات' }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
    expect(updateScheme).toHaveBeenCalledWith(scheme.id, expect.objectContaining({
      scheme_type: 'revenue_share',
      contract_rule: contractRule,
      target_orders: null,
      target_bonus: null,
    }));
    expect(deleteSchemeTiers).toHaveBeenCalledWith(scheme.id);
    expect(insertSchemeTiers).not.toHaveBeenCalled();
  });

  it('edits and saves a target_salary scheme without leaking NaN on cleared inputs', async () => {
    const targetRule = { targetSalary: 3000, extraRate: 8, shortfallMode: 'prorate' } as const;
    const onSuccess = vi.fn();
    render(
      <MemoryRouter>
        <ReactAriaRootProvider>
          <SchemeFormModal open onOpenChange={vi.fn()}
            editing={{ ...scheme, scheme_type: 'target_salary', target_orders: 400, contract_rule: targetRule }}
            initialTiers={[]} apps={[]} onSuccess={onSuccess} />
        </ReactAriaRootProvider>
      </MemoryRouter>,
    );

    const salaryInput = screen.getByRole('spinbutton', { name: 'راتب التارجت' });
    fireEvent.change(salaryInput, { target: { value: '' } });
    expect(screen.getByRole('status')).toHaveTextContent('0');
    expect(screen.getByRole('status')).not.toHaveTextContent('NaN');

    fireEvent.change(salaryInput, { target: { value: '3200' } });
    expect(screen.getByRole('status')).toHaveTextContent('3,200');
    fireEvent.click(screen.getByRole('button', { name: 'حفظ التعديلات' }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
    expect(updateScheme).toHaveBeenCalledWith(scheme.id, expect.objectContaining({
      scheme_type: 'target_salary',
      target_orders: 400,
      target_bonus: null,
      contract_rule: { targetSalary: 3200, extraRate: 8, shortfallMode: 'prorate' },
    }));
  });

  describe('hours_target', () => {
    const hoursRule = { targetSalary: 2100, extraRate: 8, shortfallMode: 'hourly', shortfallRate: 6 } as const;
    const renderModal = (props: Partial<Parameters<typeof SchemeFormModal>[0]> = {}) => render(
      <MemoryRouter>
        <ReactAriaRootProvider>
          <SchemeFormModal open onOpenChange={vi.fn()} editing={null} initialTiers={[]} apps={[]} onSuccess={vi.fn()} {...props} />
        </ReactAriaRootProvider>
      </MemoryRouter>,
    );

    it('offers the hours scheme with hour-based fields and four shortfall modes', async () => {
      renderModal();
      fireEvent.click(screen.getByRole('button', { name: /نوع السكيمة/ }));
      fireEvent.click(await screen.findByRole('option', { name: 'راتب مقابل ساعات الدوام' }));

      expect(await screen.findByRole('spinbutton', { name: 'سعر الساعة بعد التارجت' })).toBeInTheDocument();
      expect(screen.queryByRole('spinbutton', { name: 'عدد الطلبات المستهدف' })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /طريقة الحساب تحت التارجت/ }));
      const options = await screen.findAllByRole('option');
      expect(options.map((o) => o.textContent)).toEqual([
        'حسب نسبة الساعات', 'خصم عن كل ساعة ناقصة', 'سعر للساعة تحت التارجت', 'لا شيء تحت التارجت',
      ]);
    });

    it('previews against the linked app\'s hours target and saves the rule without an orders target', async () => {
      const onSuccess = vi.fn();
      renderModal({
        editing: { ...scheme, scheme_type: 'hours_target', contract_rule: hoursRule },
        apps: [{ id: 'amz', name: 'أمازون', scheme_id: scheme.id, monthly_hours_target: 250 }],
        onSuccess,
      });

      fireEvent.change(screen.getByLabelText('عدد الساعات للمعاينة'), { target: { value: '240' } });
      expect(screen.getByRole('status')).toHaveTextContent('1,440');
      expect(screen.getByText(/250/)).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'حفظ التعديلات' }));
      await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
      expect(updateScheme).toHaveBeenCalledWith(scheme.id, expect.objectContaining({
        scheme_type: 'hours_target',
        contract_rule: hoursRule,
        target_orders: null,
        target_bonus: null,
        monthly_amount: null,
      }));
      expect(insertSchemeTiers).not.toHaveBeenCalled();
    });

    it('previews against 260 hours and says so when no app is linked', () => {
      renderModal({ editing: { ...scheme, scheme_type: 'hours_target', contract_rule: { ...hoursRule, shortfallMode: 'prorate' } } });
      fireEvent.change(screen.getByLabelText('عدد الساعات للمعاينة'), { target: { value: '240' } });
      expect(screen.getByRole('status')).toHaveTextContent('1,938');
      expect(screen.getByText(/260 ساعة/)).toBeInTheDocument();
    });
  });

  it('renders every tier row even when the watched tiers lag behind the field array', () => {
    lagState.enabled = true;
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
