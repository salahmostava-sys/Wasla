import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ViolationReviewQueue } from './ViolationReviewQueue';
import { violationService } from '@services/violationService';
import { advanceService } from '@services/advanceService';

vi.mock('@services/violationService', () => ({
  violationService: {
    getViolationReviews: vi.fn(),
    deleteViolationReviews: vi.fn(),
    assignViolationReview: vi.fn(),
    getRentalVehiclePlates: vi.fn(),
  },
}));

vi.mock('@services/advanceService', () => ({
  advanceService: {
    createBulkAdvancesFromViolations: vi.fn(),
    getEmployeesForViolationImport: vi.fn(),
  },
}));

vi.mock('@shared/components/ui/sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const mockReviews = [
  {
    id: 'rev-1',
    violation_number: 'V-1001',
    incident_date: '2026-03-01',
    violation_time: '14:30',
    violation_city: 'الرياض',
    amount: 500,
    violation_description: 'تجاوز سرعة 20 كم/س',
    violation_plate_number: 'أ ب ج 1234',
    violation_vehicle_brand: 'Toyota',
    note: null,
    assigned_employee_id: 'emp-1',
    assignment_source: 'plate' as const,
    charged_lessor_name: null,
    status: 'pending' as const,
    employees: {
      id: 'emp-1',
      name: 'أحمد محمود',
    },
  },
];

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
};

describe('ViolationReviewQueue', () => {
  beforeEach(() => {
    vi.mocked(violationService.getRentalVehiclePlates).mockResolvedValue([]);
  });

  it('renders queue controls and empty state initially', async () => {
    vi.mocked(violationService.getViolationReviews).mockResolvedValue([]);
    vi.mocked(advanceService.getEmployeesForViolationImport).mockResolvedValue([]);

    render(
      <ViolationReviewQueue
        canEdit={true}
        canDelete={true}
        onImport={vi.fn()}
        onTransferred={vi.fn()}
      />,
      { wrapper: createWrapper() }
    );

    expect(screen.getByRole('button', { name: /استيراد/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(violationService.getViolationReviews).toHaveBeenCalled();
    });
  });

  it('renders rows returned from getViolationReviews', async () => {
    vi.mocked(violationService.getViolationReviews).mockResolvedValue(mockReviews);
    vi.mocked(advanceService.getEmployeesForViolationImport).mockResolvedValue([
      { id: 'emp-1', name: 'أحمد محمود', national_id: '10001', status: 'active', sponsorship_status: 'sponsored', probation_end_date: null },
    ]);

    render(
      <ViolationReviewQueue
        canEdit={true}
        canDelete={true}
        onImport={vi.fn()}
        onTransferred={vi.fn()}
      />,
      { wrapper: createWrapper() }
    );

    await waitFor(() => {
      expect(screen.getByText('V-1001')).toBeInTheDocument();
    });
  });

  it('keeps the rental company and charged party in one table column', async () => {
    vi.mocked(violationService.getViolationReviews).mockResolvedValue([
      mockReviews[0],
      { ...mockReviews[0], id: 'rev-2', violation_number: 'V-1002', violation_plate_number: '9771 ب أ' },
    ]);
    vi.mocked(advanceService.getEmployeesForViolationImport).mockResolvedValue([]);
    // The fleet stores this plate letters-first; the report writes it digits-first.
    vi.mocked(violationService.getRentalVehiclePlates).mockResolvedValue([
      { plate_number: 'أ ب 9771', plate_number_en: null, rental_lessor_name: 'شركة الرياض للتأجير', rental_start_date: '2026-01-01', rental_end_date: null },
    ]);

    render(
      <ViolationReviewQueue
        canEdit={true}
        canDelete={true}
        onImport={vi.fn()}
        onTransferred={vi.fn()}
      />,
      { wrapper: createWrapper() }
    );

    expect(await screen.findByText('V-1002')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader')).toHaveLength(10);
    expect(screen.getAllByRole('row')[2].querySelectorAll('td')).toHaveLength(10);
  });

  it('triggers onImport callback when import button is clicked', async () => {
    vi.mocked(violationService.getViolationReviews).mockResolvedValue([]);
    vi.mocked(advanceService.getEmployeesForViolationImport).mockResolvedValue([]);
    const onImport = vi.fn();

    render(
      <ViolationReviewQueue
        canEdit={true}
        canDelete={true}
        onImport={onImport}
        onTransferred={vi.fn()}
      />,
      { wrapper: createWrapper() }
    );

    fireEvent.click(screen.getByRole('button', { name: /استيراد/i }));
    expect(onImport).toHaveBeenCalledOnce();
  });
});
