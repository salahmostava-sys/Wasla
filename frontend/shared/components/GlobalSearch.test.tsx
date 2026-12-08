import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { LanguageProvider } from '@app/providers/LanguageContext';
// Shared MSW fixtures are outside the production path aliases.
// eslint-disable-next-line no-restricted-imports
import { server } from '../../tests/mocks/server';
import GlobalSearch from '@shared/components/GlobalSearch';

function renderSearch() {
  render(<MemoryRouter><LanguageProvider><GlobalSearch /></LanguageProvider></MemoryRouter>);
  return screen.getByRole('textbox', { name: 'البحث العام في الموظفين والمركبات' });
}

function searchRow(name: string) {
  return { id: name, name, name_en: null, phone: null, national_id: null, status: 'active', sponsorship_status: null, probation_end_date: null, job_title: 'rider' };
}

describe('global search', () => {
  it('is a white pill with a hairline and shows its Ctrl K shortcut until you type', () => {
    const input = renderSearch();
    const field = input.closest('div.rounded-full');
    expect(field).not.toBeNull();
    expect(field).toHaveClass('bg-card', 'border-border');
    expect(screen.getByText('Ctrl K')).toHaveAttribute('aria-hidden', 'true');
    fireEvent.change(input, { target: { value: 'x' } });
    expect(screen.queryByText('Ctrl K')).not.toBeInTheDocument();
  });

  it('links a vehicle result to that selected vehicle instead of the unfiltered inventory (UX-10)', async () => {
    const vehicle = { id: 'vehicle-214', plate_number: 'أ ب ج 2147', brand: 'هوندا', model: 'Wave', status: 'active' };
    server.use(
      http.get('*/api/data', ({ request }) => {
        const path = new URL(request.url).searchParams.get('path') ?? '';
        return HttpResponse.json(path.startsWith('/rest/v1/vehicles?') ? [vehicle] : []);
      }),
    );

    fireEvent.change(renderSearch(), { target: { value: '2147' } });
    const result = await screen.findByRole('link', { name: /أ ب ج 2147/u });
    const destination = new URL(result.getAttribute('href') ?? '', window.location.origin);

    expect(destination.pathname).toBe('/motorcycles');
    expect(destination.searchParams.get('vehicle')).toBe(vehicle.id);
  });

  it('shows a service failure separately from no matches and allows retrying', async () => {
    let failing = true;
    server.use(
      http.get('*/api/data', ({ request }) => {
        const path = new URL(request.url).searchParams.get('path') ?? '';
        if (path.startsWith('/rest/v1/vehicles?')) return HttpResponse.json([]);
        return failing ? HttpResponse.json({ message: 'unavailable' }, { status: 400 }) :
          HttpResponse.json([searchRow('Recovered rider')]);
      }),
    );
    fireEvent.change(renderSearch(), { target: { value: 'rider' } });
    await screen.findByRole('alert');
    expect(screen.queryByText('لا توجد نتائج')).not.toBeInTheDocument();
    failing = false;
    fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));
    expect(await screen.findByRole('link', { name: 'Recovered rider' })).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the latest results when an earlier request resolves afterwards', async () => {
    let releaseOld!: () => void;
    const oldResponse = new Promise<void>(resolve => { releaseOld = resolve; });
    let oldStarted = false;
    server.use(
      http.get('*/api/data', async ({ request }) => {
        const path = new URL(request.url).searchParams.get('path') ?? '';
        if (path.startsWith('/rest/v1/vehicles?')) return HttpResponse.json([]);
        const old = new URL(path, 'https://test.supabase.co').searchParams.get('or')?.includes('old');
        if (old) { oldStarted = true; await oldResponse; }
        return HttpResponse.json([searchRow(old ? 'Old rider' : 'New rider')]);
      }),
    );
    const input = renderSearch();
    fireEvent.change(input, { target: { value: 'old' } });
    await waitFor(() => expect(oldStarted).toBe(true));
    fireEvent.change(input, { target: { value: 'new' } });
    expect(await screen.findByRole('link', { name: 'New rider' })).toBeVisible();
    await act(async () => { releaseOld(); await new Promise(resolve => setTimeout(resolve, 100)); });
    expect(screen.getByRole('link', { name: 'New rider' })).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Old rider' })).not.toBeInTheDocument();
  });
});
