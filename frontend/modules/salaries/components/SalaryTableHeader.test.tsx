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
          customColumns={[
            { fullKey: 'custom:bonus', label: 'مكافأة', columnType: 'bonus' },
            { fullKey: 'custom:uniform', label: 'الزي', columnType: 'deduction' },
          ]}
          additionColumnCount={4}
          deductionColumnCount={3}
          sortField={null}
          sortDir="asc"
          onSort={onSort}
        />
      </table>,
    );

    expect(screen.getByRole('button', { name: /الاسم/ })).toBeInTheDocument();
    fireEvent.click(screen.getByText('الاسم'));

    expect(onSort).toHaveBeenCalledOnce();
    expect(onSort).toHaveBeenCalledWith('employeeName');

    fireEvent.click(screen.getByText('HungerStation'));
    fireEvent.click(screen.getByText('الزي'));

    expect(onSort).toHaveBeenNthCalledWith(2, 'HungerStation');
    expect(onSort).toHaveBeenNthCalledWith(3, 'custom:uniform');
  });

  it('applies semantic tones to fixed and dynamic payroll columns', () => {
    render(
      <table>
        <SalaryTableHeader
          platforms={[]}
          platformColors={{}}
          customColumns={[
            { fullKey: 'custom:bonus', label: 'مكافأة', columnType: 'bonus' },
            { fullKey: 'custom:uniform', label: 'الزي', columnType: 'deduction' },
          ]}
          additionColumnCount={4}
          deductionColumnCount={4}
          sortField={null}
          sortDir={null}
          onSort={vi.fn()}
        />
      </table>,
    );

    expect(screen.getByText('حوافز').closest('th')).toHaveClass('!bg-success/[0.10]');
    expect(screen.getByText('مكافأة').closest('th')).toHaveClass('!bg-success/[0.10]');
    expect(screen.getByText('سلف').closest('th')).toHaveClass('!bg-destructive/[0.10]');
    expect(screen.getByText('الزي').closest('th')).toHaveClass('!bg-destructive/[0.10]');
  });
});
