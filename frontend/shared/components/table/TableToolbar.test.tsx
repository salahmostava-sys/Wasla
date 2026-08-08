import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TableToolbar, TableToolbarGroup, TableToolbarPrimary, TableToolbarSummary } from './TableToolbar';

describe('TableToolbar', () => {
  it('provides a named region with composable controls and a live result summary', () => {
    render(
      <TableToolbar ariaLabel="أدوات المركبات">
        <TableToolbarPrimary><input aria-label="البحث" /></TableToolbarPrimary>
        <TableToolbarGroup><button type="button">الحالة</button></TableToolbarGroup>
        <TableToolbarSummary>3 من 10</TableToolbarSummary>
      </TableToolbar>,
    );

    expect(screen.getByRole('region', { name: 'أدوات المركبات' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'البحث' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('3 من 10');
  });
});
