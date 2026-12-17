import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderEmployeeCell, type CellContext } from './EmployeeTableRenderers';

const nameCell = (name: string) => ({
  col: { key: 'name' },
  emp: { id: 'employee-1', name, personal_photo_url: null },
  setSelectedEmployee: vi.fn(),
}) as unknown as CellContext;

describe('employee name cell', () => {
  it('lets the name set its own direction, so an Arabic name in the English UI truncates at its end, not its start', () => {
    render(<table><tbody><tr>{renderEmployeeCell(nameCell('أحسن علي محمد أمير'))}</tr></tbody></table>);
    const name = screen.getByText('أحسن علي محمد أمير');
    expect(name).toHaveAttribute('dir', 'auto');
    expect(name).toHaveClass('truncate');
    expect(screen.getByRole('button')).toHaveAttribute('title', name.textContent);
  });

  it('opens the profile from the name without rendering a photo or initials', () => {
    const ctx = nameCell('Sara Ali');
    ctx.emp.personal_photo_url = 'employees/photo.jpg';
    render(<table><tbody><tr>{renderEmployeeCell(ctx)}</tr></tbody></table>);
    const button = screen.getByRole('button', { name: 'Sara Ali' });
    expect(button.querySelector('img')).toBeNull();
    expect(button.textContent).toBe('Sara Ali');
    fireEvent.click(button);
    expect(ctx.setSelectedEmployee).toHaveBeenCalledWith('employee-1');
  });
});
