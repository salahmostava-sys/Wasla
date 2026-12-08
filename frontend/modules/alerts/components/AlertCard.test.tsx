import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import type { Alert } from '@shared/lib/alertsBuilder';
import { MemoryRouter } from 'react-router-dom';
import { AlertCard, AlertTypeIcon } from './AlertCard';

describe('AlertTypeIcon', () => {
  it.each(['residency', 'vehicle_rental', 'leave_return_overdue', 'exit_reentry_visa', 'unknown-alert-type'])(
    'renders the shared icon resolver for %s alerts',
    (type) => {
      const { container } = render(<AlertTypeIcon type={type} size={16} />);

      expect(container.querySelector('svg')).toHaveAttribute('width', '16');
      expect(container.querySelector('svg')).toHaveAttribute('height', '16');
    },
  );
});

const createAlert = (overrides: Partial<Alert> = {}): Alert => ({
  id: 'res-emp-1',
  type: 'residency',
  entityName: 'أحمد محمد',
  dueDate: '2026-09-01',
  daysLeft: 5,
  severity: 'urgent',
  resolved: false,
  assignedTo: null,
  assignedName: null,
  residencyRenewalCost: 2_400,
  commercialRecordName: 'السجل الرئيسي',
  ...overrides,
});

const noop = () => {};

const renderCard = (alert: Alert, overrides: Partial<Parameters<typeof AlertCard>[0]> = {}) => render(
  <MemoryRouter>
    <AlertCard
      alert={alert}
      canEdit
      onManage={noop}
      onDefer={noop}
      onResolve={noop}
      {...overrides}
    />
  </MemoryRouter>,
);

describe('AlertCard', () => {
  afterEach(async () => {
    await i18n.changeLanguage('ar');
  });

  it('renders the type, severity, and follow-up labels from i18n', () => {
    renderCard(createAlert({ workflowStatus: 'snoozed', snoozedUntil: '2026-09-20' }));

    expect(screen.getByText('إقامة')).toBeInTheDocument();
    expect(screen.getByText('عاجل')).toBeInTheDocument();
    expect(screen.getByText('مؤجل')).toBeInTheDocument();
    expect(screen.getByText('متبقي 5 أيام')).toBeInTheDocument();
    expect(screen.getByText('2026-09-01')).toBeInTheDocument();
    expect(screen.getByText('2026-09-20')).toBeInTheDocument();
    expect(screen.getByText('2,400.00 ر.س')).toBeInTheDocument();
  });

  it('switches every label when the UI language changes', async () => {
    await i18n.changeLanguage('en');
    renderCard(createAlert());

    expect(screen.getByText('Residency')).toBeInTheDocument();
    expect(screen.getByText('Urgent')).toBeInTheDocument();
    expect(screen.getByText('5 days left')).toBeInTheDocument();
    expect(screen.getByText('2,400.00 SAR')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resolve' })).toBeInTheDocument();
  });

  it('flags a residency whose commercial record carries no renewal cost', () => {
    renderCard(createAlert({ residencyRenewalCost: null, estimatedCost: null }));

    expect(screen.getByText('غير محددة في السجل التجاري')).toBeInTheDocument();
  });

  it('falls back to the unassigned label when nobody owns the alert', () => {
    renderCard(createAlert());

    expect(screen.getByText('غير مسند')).toBeInTheDocument();
  });

  it('hides the write actions for a viewer without edit permission', () => {
    renderCard(createAlert(), { canEdit: false });

    expect(screen.queryByRole('button', { name: 'حسم' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'تأجيل' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'إدارة' })).not.toBeInTheDocument();
  });

  it('wires each action button to its handler', () => {
    const onManage = vi.fn();
    const onDefer = vi.fn();
    const onResolve = vi.fn();
    const alert = createAlert();
    renderCard(alert, { onManage, onDefer, onResolve });

    fireEvent.click(screen.getByRole('button', { name: 'إدارة' }));
    fireEvent.click(screen.getByRole('button', { name: 'تأجيل' }));
    fireEvent.click(screen.getByRole('button', { name: 'حسم' }));

    expect(onManage).toHaveBeenCalledWith(alert);
    expect(onDefer).toHaveBeenCalledWith(alert);
    expect(onResolve).toHaveBeenCalledWith(alert);
  });

  it('offers the open-record action only for an entity the app can navigate to', () => {
    const { unmount } = renderCard(createAlert({ entityId: 'emp-1', entityType: 'employee' }));
    expect(screen.getByRole('link', { name: 'فتح السجل المرتبط' })).toHaveAttribute(
      'href',
      '/employees?employee=emp-1',
    );
    unmount();

    renderCard(createAlert({ entityId: 'acc-1', entityType: 'platform_account' }));
    expect(screen.queryByRole('link', { name: 'فتح السجل المرتبط' })).not.toBeInTheDocument();
  });
});
