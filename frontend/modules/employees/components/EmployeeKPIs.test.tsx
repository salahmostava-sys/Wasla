import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Employee } from '@modules/employees/types/employee.types';
import { EmployeeKPIs } from './EmployeeKPIs';

const rider = (id: string, status: string) => ({ id, name: id, status, sponsorship_status: 'sponsored', license_status: 'has_license' }) as unknown as Employee;

describe('EmployeeKPIs tiles', () => {
  it('draws every indicator as a tinted summary tile: label, then the figure, no icon', () => {
    const { container } = render(<EmployeeKPIs allEmployees={[rider('a', 'active'), rider('b', 'inactive')]} />);
    const tiles = [...container.querySelectorAll('[data-summary-tone]')];
    expect(tiles.length).toBeGreaterThan(10);
    for (const tile of tiles) {
      expect(tile).toHaveClass('summary-tone-card');
      expect(tile.querySelector('svg')).toBeNull();
      expect(tile.querySelector('.kpi-value')).not.toBeNull();
    }
    const total = screen.getByRole('button', { name: /إجمالي الموظفين/ });
    expect(total).toHaveAttribute('data-summary-tone', 'primary');
    expect(total.querySelector('.kpi-value')).toHaveTextContent('2');
  });

  it('greys out a document alert with nothing to show', () => {
    const { container } = render(<EmployeeKPIs allEmployees={[rider('a', 'active')]} />);
    const expired = [...container.querySelectorAll('[data-summary-tone]')].find((tile) => tile.textContent?.includes('إقامة منتهية'));
    expect(expired).toHaveAttribute('data-summary-tone', 'neutral');
  });
});
