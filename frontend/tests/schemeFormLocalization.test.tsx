import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import i18n from '@app/i18n';
import { ReactAriaRootProvider } from '@app/providers/ReactAriaProvider';
import { SchemeFormModal } from '@modules/salaries/components/schemes/SchemeFormModal';
import { server } from './mocks/server';

vi.mock('@shared/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));

let requests: { method: string; path: URL; body: unknown }[];
beforeEach(() => {
  requests = [];
  // Exercise the actual service, Supabase SDK and data gateway; intercept HTTP only.
  server.use(
    http.all('*/api/data', async ({ request }) => {
      const path = new URL(new URL(request.url).searchParams.get('path') ?? '/', 'http://fixture');
      const body: unknown = request.method === 'DELETE' ? null : await request.json();
      requests.push({ method: request.method, path, body });
      return schemeFixtureResponse(path, request.method);
    }),
  );
});
afterEach(async () => {
  await i18n.changeLanguage('ar');
});

describe('Scheme form language and save compatibility', () => {
  it('validates an English fixed salary form and preserves the name, amount and scheme code', async () => {
    await i18n.changeLanguage('en');
    const onSuccess = vi.fn();
    render(
      <MemoryRouter>
        <ReactAriaRootProvider>
          <SchemeFormModal
            open
            onOpenChange={vi.fn()}
            editing={{
              id: 'scheme-1',
              name: 'نظام شهري',
              scheme_type: 'fixed_monthly',
              monthly_amount: 2100,
              status: 'active',
            }}
            initialTiers={[]}
            apps={[]}
            onSuccess={onSuccess}
          />
        </ReactAriaRootProvider>
      </MemoryRouter>,
    );
    expect(screen.getByRole('dialog')).toHaveAttribute('dir', 'ltr');
    const amount = screen.getByRole('spinbutton');
    fireEvent.change(amount, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Monthly salary is required')).toBeVisible();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(requests).toEqual([]);
    fireEvent.change(amount, { target: { value: '2300.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe('POST');
    expect(requests[0].path.pathname).toBe('/rest/v1/rpc/save_salary_scheme_with_tiers');
    expect(requests[0].body).toEqual({
      p_scheme_id: 'scheme-1',
      p_name: 'نظام شهري',
      p_scheme_type: 'fixed_monthly',
      p_monthly_amount: 2300.5,
      p_target_orders: null,
      p_target_bonus: null,
      p_contract_rule: null,
      p_tiers: [],
      p_assign_app_id: null,
    });
  });

  it('creates an English order scheme with unchanged tier boundaries and type', async () => {
    await i18n.changeLanguage('en');
    const onSuccess = vi.fn();
    render(
      <MemoryRouter>
        <ReactAriaRootProvider>
          <SchemeFormModal
            open
            onOpenChange={vi.fn()}
            editing={null}
            initialTiers={[]}
            apps={[]}
            onSuccess={onSuccess}
          />
        </ReactAriaRootProvider>
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByPlaceholderText('Example: Hunger Q2 2025'), {
      target: { value: 'سكيمة تجريبية' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add scheme' }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe('POST');
    expect(requests[0].path.pathname).toBe('/rest/v1/rpc/save_salary_scheme_with_tiers');
    expect(requests[0].body).toEqual({
      p_scheme_id: null,
      p_name: 'سكيمة تجريبية',
      p_scheme_type: 'order_based',
      p_monthly_amount: null,
      p_target_orders: null,
      p_target_bonus: null,
      p_tiers: [
        {
          from_orders: 1,
          to_orders: 500,
          price_per_order: 5,
          tier_order: 1,
          tier_type: 'total_multiplier',
          incremental_threshold: null,
          incremental_price: null,
        },
      ],
      p_contract_rule: null,
      p_assign_app_id: null,
    });
  });
});

function schemeFixtureResponse(path: URL, method: string) {
  if (method === 'POST') {
    if (path.pathname === '/rest/v1/rpc/save_salary_scheme_with_tiers') {
      return HttpResponse.json('new-scheme');
    }
    if (path.pathname === '/rest/v1/salary_schemes') {
      return HttpResponse.json({ id: 'new-scheme' });
    }
  }
  if (['/rest/v1/salary_schemes', '/rest/v1/salary_scheme_tiers'].includes(path.pathname)) {
    return new HttpResponse(null, { status: 204 });
  }
  return HttpResponse.json({ message: 'Unexpected fixture write' }, { status: 400 });
}
