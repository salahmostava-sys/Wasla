import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ViolationAdvanceStatusCell } from './ViolationAdvanceStatusCell';
import type { ViolationRecord } from '../types/violation.types';

const baseRecord: ViolationRecord = {
  id: 'v-1',
  employee_id: 'emp-1',
  employee_name: 'محمد أحمد',
  national_id: '1098765432',
  violation_details: 'تجاوز سرعة',
  incident_date: '2026-03-01',
  amount: 300,
  apply_month: '2026-03',
  status: 'pending',
  linked_advance_id: null,
};

describe('ViolationAdvanceStatusCell', () => {
  it('renders default dash when not converted', () => {
    render(<ViolationAdvanceStatusCell v={baseRecord} convertedAdv={false} />);
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('renders converted legacy badge when convertedAdv is true', () => {
    render(<ViolationAdvanceStatusCell v={baseRecord} convertedAdv={true} />);
    expect(screen.getByText('محوّل (قديم)')).toBeInTheDocument();
  });

  it('renders linked advance badge when linked_advance_id is set', () => {
    const recordWithAdvance: ViolationRecord = {
      ...baseRecord,
      linked_advance_id: 'adv-123456789',
    };

    render(<ViolationAdvanceStatusCell v={recordWithAdvance} convertedAdv={false} />);
    expect(screen.getByText('محوّل لسلفة')).toBeInTheDocument();
    expect(screen.getByText('adv-1234…')).toBeInTheDocument();
  });
});
