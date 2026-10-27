import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { EditableCell } from './SalaryTableCells';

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
