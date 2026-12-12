import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import type { App, Employee } from '@modules/orders/types';
import type { ShiftRow } from '@modules/orders/lib/shiftsGrid';
import { ShiftsTab } from './ShiftsTab';

const hoursApp: App = {
  id: 'amz', name: 'أمازون', work_type: 'shift', track_hours: true, monthly_hours_target: 260, default_shift_hours: 10,
};
const plainShiftApp: App = { id: 'noon', name: 'نون مينتس', work_type: 'shift', track_hours: false };

const employees: Employee[] = [
  { id: 'e1', name: 'أحمد علي', salary_type: 'shift', status: 'active', sponsorship_status: null },
];

function shiftsFor(employeeId: string, appId: string, days: number, hours: number): ShiftRow[] {
  return Array.from({ length: days }, (_, i) => ({
    employee_id: employeeId,
    app_id: appId,
    date: `2026-11-${String(i + 1).padStart(2, '0')}`,
    hours_worked: hours,
  }));
}

type RenderOptions = {
  apps?: App[];
  selectedAppId?: string;
  shifts?: ShiftRow[];
  staff?: Employee[];
  onSelectApp?: (id: string) => void;
  onSave?: (rows: ShiftRow[]) => Promise<void>;
};

function renderTab({
  apps = [hoursApp],
  selectedAppId = 'amz',
  shifts = [],
  staff = employees,
  onSelectApp = vi.fn(),
  onSave = vi.fn().mockResolvedValue(undefined),
}: RenderOptions = {}) {
  return render(
    <ShiftsTab
      year={2026}
      month={11}
      shifts={shifts}
      employees={staff}
      apps={apps}
      selectedAppId={selectedAppId}
      onSelectApp={onSelectApp}
      loading={false}
      onPrevMonth={vi.fn()}
      onNextMonth={vi.fn()}
      onSave={onSave}
      canEdit
    />,
  );
}

const cell = (name: string, day: number) => screen.getByRole('button', { name: new RegExp(`^${name} — يوم ${day}:`) });
const openCell = async (name: string, day: number) => {
  fireEvent.click(cell(name, day));
  return screen.findByRole('dialog');
};
const hoursInput = () => screen.getByRole('textbox', { name: 'عدد الساعات' });
const summaryHours = () => screen.getByText('/260').previousElementSibling;

describe('ShiftsTab hours mode', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('ar');
  });

  it('opens an hours menu when a cell is clicked', async () => {
    renderTab();
    const menu = await openCell('أحمد علي', 3);
    expect(within(menu).getByRole('textbox', { name: 'عدد الساعات' })).toBeInTheDocument();
  });

  it('stores typed hours and adds them to the monthly summary', async () => {
    renderTab();
    await openCell('أحمد علي', 3);
    fireEvent.change(hoursInput(), { target: { value: '7.5' } });
    fireEvent.keyDown(hoursInput(), { key: 'Enter' });

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(cell('أحمد علي', 3)).toHaveTextContent('7.5');
    expect(summaryHours()).toHaveTextContent('7.5');
  });

  it('accepts a quick hours button', async () => {
    renderTab();
    const menu = await openCell('أحمد علي', 4);
    fireEvent.click(within(menu).getByRole('button', { name: '12' }));
    await waitFor(() => expect(cell('أحمد علي', 4)).toHaveTextContent('12'));
  });

  it('fills the app default day for «حاضر», and hides it without a default', async () => {
    const { unmount } = renderTab();
    let menu = await openCell('أحمد علي', 5);
    fireEvent.click(within(menu).getByRole('button', { name: /حاضر/ }));
    await waitFor(() => expect(cell('أحمد علي', 5)).toHaveTextContent('10'));
    unmount();

    renderTab({ apps: [{ ...hoursApp, default_shift_hours: null }] });
    menu = await openCell('أحمد علي', 5);
    expect(within(menu).queryByRole('button', { name: /حاضر/ })).toBeNull();
  });

  it('records paid leave without adding hours', async () => {
    renderTab({ shifts: shiftsFor('e1', 'amz', 1, 9) });
    const menu = await openCell('أحمد علي', 6);
    fireEvent.click(within(menu).getByRole('button', { name: 'إجازة براتب' }));
    await waitFor(() => expect(cell('أحمد علي', 6)).toHaveTextContent('إجازة'));
    expect(summaryHours()).toHaveTextContent('9');
  });

  it('keeps the menu open with an error for hours outside a day', async () => {
    renderTab();
    await openCell('أحمد علي', 7);
    fireEvent.change(hoursInput(), { target: { value: '30' } });
    fireEvent.keyDown(hoursInput(), { key: 'Enter' });

    expect(await screen.findByRole('alert')).toHaveTextContent('0.5');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(cell('أحمد علي', 7)).not.toHaveTextContent('30');
  });

  it('opens the menu prefilled when a digit is typed on a focused cell', async () => {
    renderTab();
    fireEvent.keyDown(cell('أحمد علي', 8), { key: '9' });
    await screen.findByRole('dialog');
    expect(hoursInput()).toHaveValue('9');
  });

  it('clears a cell with Delete', () => {
    renderTab({ shifts: shiftsFor('e1', 'amz', 3, 9) });
    expect(cell('أحمد علي', 2)).toHaveTextContent('9');
    fireEvent.keyDown(cell('أحمد علي', 2), { key: 'Delete' });
    expect(cell('أحمد علي', 2)).not.toHaveTextContent('9');
  });

  it('marks employees eligible or short of the target and counts them', () => {
    const staff: Employee[] = [
      ...employees,
      { id: 'e2', name: 'سعيد محمد', salary_type: 'shift', status: 'active', sponsorship_status: null },
    ];
    renderTab({ staff, shifts: [...shiftsFor('e1', 'amz', 26, 10), ...shiftsFor('e2', 'amz', 24, 10)] });

    expect(screen.getByText('صالح', { selector: '[data-hours-status="ok"]' })).toBeInTheDocument();
    expect(screen.getByText('−20', { selector: '[data-hours-status="near"]' })).toBeInTheDocument();
    expect(screen.getByText('صالح 1')).toBeInTheDocument();
    expect(screen.getByText('قريب 1')).toBeInTheDocument();
    expect(screen.getByText('بعيد 0')).toBeInTheDocument();
  });
});

describe('ShiftsTab app selector', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('ar');
  });

  const openAppSelect = () => fireEvent.click(screen.getByRole('button', { name: /المنصة/ }));

  it('lists every shift app and selects another', async () => {
    const onSelectApp = vi.fn();
    renderTab({ apps: [hoursApp, plainShiftApp], onSelectApp });
    openAppSelect();
    expect(await screen.findByRole('option', { name: 'أمازون' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('option', { name: 'نون مينتس' }));
    expect(onSelectApp).toHaveBeenCalledWith('noon');
  });

  it('confirms before discarding unsaved edits when the app changes', async () => {
    const onSelectApp = vi.fn();
    renderTab({ apps: [hoursApp, plainShiftApp], onSelectApp });
    const menu = await openCell('أحمد علي', 3);
    fireEvent.click(within(menu).getByRole('button', { name: '12' }));
    await waitFor(() => expect(cell('أحمد علي', 3)).toHaveTextContent('12'));

    openAppSelect();
    fireEvent.click(await screen.findByRole('option', { name: 'نون مينتس' }));
    const confirm = await screen.findByRole('dialog', { name: 'تعديلات غير محفوظة' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'إلغاء' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'تعديلات غير محفوظة' })).not.toBeInTheDocument());
    expect(onSelectApp).not.toHaveBeenCalled();
    expect(cell('أحمد علي', 3)).toHaveTextContent('12');

    openAppSelect();
    fireEvent.click(await screen.findByRole('option', { name: 'نون مينتس' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'تعديلات غير محفوظة' })).getByRole('button', { name: 'تجاهل التعديلات' }));
    expect(onSelectApp).toHaveBeenCalledWith('noon');
  });

  it('keeps the attendance options for a plain shift app', async () => {
    renderTab({ apps: [plainShiftApp], selectedAppId: 'noon' });
    fireEvent.click(cell('أحمد علي', 3));
    expect(await screen.findByRole('option', { name: 'حاضر (1)' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'عدد الساعات' })).toBeNull();
    expect(screen.queryByText('/260')).toBeNull();
  });
});
