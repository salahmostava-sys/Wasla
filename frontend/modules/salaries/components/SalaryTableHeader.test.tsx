import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SalaryTableHeader } from './SalaryTableHeader';

describe('SalaryTableHeader', () => {
  it('requests sorting by the selected salary column', () => {
    const onSort = vi.fn();
    render(
      <table>
        <SalaryTableHeader
          platforms={['HungerStation']}
          platformColors={{ HungerStation: { header: '#fff', headerText: '#111' } }}
          customColumns={[{ fullKey: 'custom:uniform', label: 'الزي' }]}
          deductionColumnCount={3}
          sortField={null}
          sortDir="asc"
          onSort={onSort}
        />
      </table>,
    );

    fireEvent.click(screen.getByText('الاسم'));

    expect(onSort).toHaveBeenCalledOnce();
    expect(onSort).toHaveBeenCalledWith('employeeName');

    fireEvent.click(screen.getByText('HungerStation'));
    fireEvent.click(screen.getByText('الزي'));

    expect(onSort).toHaveBeenNthCalledWith(2, 'HungerStation');
    expect(onSort).toHaveBeenNthCalledWith(3, 'custom:uniform');
  });
});
