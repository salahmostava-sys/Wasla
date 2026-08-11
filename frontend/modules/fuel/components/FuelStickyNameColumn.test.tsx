import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FuelMetricTable } from './FuelMetricTable';
import { FuelSummaryTable } from './FuelSummaryTable';

const employee = { id: 'employee-1', name: 'أحمد علي' };
const stripedEmployee = { id: 'employee-2', name: 'خالد سعيد' };

describe('fuel table sticky rider-name column', () => {
  it('uses an opaque card background in the editable metric table', () => {
    render(
      <FuelMetricTable
        metric="fuel"
        employees={[employee, stripedEmployee]}
        dailyRows={[]}
        year={2026}
        month={8}
        search=""
        canEdit={false}
        onSaveCell={async () => undefined}
      />,
    );

    expect(screen.getByText(stripedEmployee.name).closest('td')).toHaveClass('bg-card');
  });

  it('uses an opaque card background in the summary table', () => {
    render(
      <MemoryRouter>
      <FuelSummaryTable
        monthly={[
          {
            employee_id: employee.id,
            employee_name: employee.name,
            fuel_cost: 0,
            orders_count: 0,
            km_total: 0,
            daily_count: 0,
          },
          {
            employee_id: stripedEmployee.id,
            employee_name: stripedEmployee.name,
            fuel_cost: 0,
            orders_count: 0,
            km_total: 0,
            daily_count: 0,
          },
        ]}
        daily={[]}
        dailyOrderRows={[]}
        monthYear="2026-08"
      />
      </MemoryRouter>,
    );

    expect(screen.getByText(stripedEmployee.name).closest('td')).toHaveClass('bg-card');
  });
});
