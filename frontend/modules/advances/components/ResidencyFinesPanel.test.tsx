import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { ResidencyFinesPanel } from './ResidencyFinesPanel';

const mocks = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), remove: vi.fn() }));
vi.mock('@services/residencyFineService', () => ({
  residencyFineService: { list: mocks.list, create: mocks.create, remove: mocks.remove },
}));

function renderPanel(canEdit = true) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ResidencyFinesPanel uid="user-1" enabled employees={[{ id: 'e1', name: 'Ahmed Ali', national_id: '2400000000' }]} canEdit={canEdit} canDelete />
    </QueryClientProvider>,
  );
}

describe('ResidencyFinesPanel', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    mocks.list.mockReset();
    mocks.create.mockReset();
  });

  it('lists recorded fines with their deduction month and total', async () => {
    mocks.list.mockResolvedValue([{
      id: 'f1', employee_id: 'e1', amount: 500, incident_date: '2026-10-12', apply_month: '2026-11',
      payment_status: 'unpaid', note: 'Late renewal', employees: { name: 'Ahmed Ali', national_id: '2400000000' },
    }]);
    renderPanel();

    expect(await screen.findByRole('cell', { name: 'Ahmed Ali' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '2026-11' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete fine for Ahmed Ali' })).toBeInTheDocument();
  });

  it('refuses to save a fine without a rider and an amount', async () => {
    mocks.list.mockResolvedValue([]);
    renderPanel();

    fireEvent.click(await screen.findByRole('button', { name: 'Add residency fine' }));
    fireEvent.click(screen.getByRole('button', { name: i18n.t('save') }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a rider and enter an amount above zero.');
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('hides adding for users who cannot edit', async () => {
    mocks.list.mockResolvedValue([]);
    renderPanel(false);

    expect(await screen.findByText('No residency fines recorded')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add residency fine' })).not.toBeInTheDocument();
  });
});
