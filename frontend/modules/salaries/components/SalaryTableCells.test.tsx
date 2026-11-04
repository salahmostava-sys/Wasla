import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SchemeData } from '@modules/salaries/types/salary.types';
import { EditableCell, PlatformOrderCell } from './SalaryTableCells';

const scheme: SchemeData = {
  id: 'delivery-scheme',
  name: 'مخطط التوصيل التجريبي',
  name_en: 'Delivery calculation',
  status: 'active',
  target_orders: null,
  target_bonus: null,
  salary_scheme_tiers: [
    { from_orders: 0, to_orders: null, price_per_order: 5, tier_order: 1, tier_type: 'total_multiplier' },
  ],
};

function PlatformCellHarness() {
  const [orders, setOrders] = useState(40);
  const [editingCell, setEditingCell] = useState<{ rowId: string; platform: string } | null>(null);
  return (
    <>
      <table><tbody><tr>
        <PlatformOrderCell
          rowId="rider-1"
          platformName="منصة التوصيل"
          tdClass=""
          metric={{ appName: 'منصة التوصيل', workType: 'orders', ordersCount: orders, shiftDays: 0, salary: orders * 5 }}
          salary={orders * 5}
          scheme={scheme}
          editingCell={editingCell}
          setEditingCell={setEditingCell}
          updatePlatformOrders={(_rowId, _platform, value) => setOrders(value)}
          rowIdx={0}
          colIdx={0}
        />
      </tr></tbody></table>
      <output aria-label="Saved orders">{orders}</output>
    </>
  );
}

describe('EditableCell', () => {
  it('keeps identical dimensions before and during editing', () => {
    render(<EditableCell value={125} onChange={vi.fn()} />);

    const display = screen.getByRole('button');
    expect(display).toHaveClass('h-7', 'w-16', 'box-border');

    fireEvent.doubleClick(display);

    // The input is itself the field box, so the sizing classes are on it directly.
    expect(screen.getByRole('spinbutton')).toHaveClass('h-7', 'w-16', 'box-border');
  });
});

describe('payroll platform cell keyboard access (UX-04)', () => {
  it('lets a keyboard user edit and commit the focused platform order count', async () => {
    render(<PlatformCellHarness />);
    const cell = screen.getByRole('cell');
    cell.focus();
    fireEvent.keyDown(cell, { key: 'Enter' });

    const editor = await screen.findByRole('spinbutton');
    fireEvent.change(editor, { target: { value: '65' } });
    fireEvent.keyDown(editor, { key: 'Enter' });

    expect(screen.getByLabelText('Saved orders')).toHaveTextContent('65');
    expect(screen.queryByRole('spinbutton')).not.toBeInTheDocument();
  });

  it('offers a focusable calculation control whose explanation can be dismissed with Escape', async () => {
    render(<PlatformCellHarness />);
    const details = screen.getByRole('button', { name: /تفاصيل|شرح|حساب|breakdown|calculation/iu });
    details.focus();
    expect(details).toHaveFocus();

    // A native button's click is also the activation emitted by Enter/Space in
    // the browser; jsdom does not synthesize that default keyboard action.
    fireEvent.click(details);
    expect(await screen.findByText(scheme.name)).toBeVisible();
    fireEvent.keyDown(document.activeElement ?? details, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByText(scheme.name)).not.toBeInTheDocument());
  });
});

describe('PlatformOrderCell stale value (F-15)', () => {
  it('blurring an untouched editor commits the latest server value, not the one from mount', async () => {
    const update = vi.fn();
    const renderCell = (orders: number, editing: boolean) => (
      <table><tbody><tr>
        <PlatformOrderCell
          rowId="rider-1"
          platformName="منصة التوصيل"
          tdClass=""
          metric={{ appName: 'منصة التوصيل', workType: 'orders', ordersCount: orders, shiftDays: 0, salary: orders * 5 }}
          salary={orders * 5}
          scheme={scheme}
          editingCell={editing ? { rowId: 'rider-1', platform: 'منصة التوصيل' } : null}
          setEditingCell={vi.fn()}
          updatePlatformOrders={update}
          rowIdx={0}
          colIdx={0}
        />
      </tr></tbody></table>
    );
    const { rerender } = render(renderCell(40, false));
    rerender(renderCell(45, false));
    rerender(renderCell(45, true));

    const editor = await screen.findByRole('spinbutton');
    fireEvent.blur(editor);

    expect(update).toHaveBeenCalledWith('rider-1', 'منصة التوصيل', 45);
  });
});
