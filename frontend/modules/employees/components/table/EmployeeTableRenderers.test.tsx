import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@shared/hooks/useSignedUrl', () => ({
  extractStoragePath: () => null,
  useSignedUrl: () => null,
}));

import { renderEmployeeCell, type CellContext } from './EmployeeTableRenderers';

const nameCell = (name: string) => ({
  col: { key: 'name' },
  emp: { id: 'employee-1', name, personal_photo_url: null },
  setSelectedEmployee: vi.fn(),
}) as unknown as CellContext;

describe('employee name cell', () => {
  it('lets the name set its own direction, so an Arabic name in the English UI truncates at its end, not its start', () => {
    render(<table><tbody><tr>{renderEmployeeCell(nameCell('أحسن علي محمد أمير'))}</tr></tbody></table>);
    expect(screen.getByText('أحسن علي محمد أمير')).toHaveAttribute('dir', 'auto');
  });
});
