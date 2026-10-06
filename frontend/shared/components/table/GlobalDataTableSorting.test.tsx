import { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { GlobalDataTableSorting } from './GlobalDataTableSorting';

describe('GlobalDataTableSorting audit regressions', () => {
  it('invalidates the announced ordering when React replaces the dataset', async () => {
    function RefreshableTable() {
      const [values, setValues] = useState([20, 10]);
      return <><button onClick={() => setValues([30, 20])}>Refresh rows</button><table className="data-table"><thead><tr><th>Amount</th></tr></thead><tbody>{values.map(value => <tr key={value}><td>{value}</td></tr>)}</tbody></table></>;
    }
    render(<><GlobalDataTableSorting /><RefreshableTable /></>);
    const header = screen.getByRole('columnheader', { name: 'Amount' });
    fireEvent.keyDown(header, { key: 'Enter' });
    await act(async () => { await Promise.resolve(); });
    expect(header).toHaveAttribute('aria-sort', 'ascending');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh rows' }));
    await act(async () => { await Promise.resolve(); });
    expect(screen.getAllByRole('cell').map(cell => cell.textContent)).toEqual(['30', '20']);
    expect(header).toHaveAttribute('aria-sort', 'none');
  });

  it('leaves native activation keys on React-owned sort buttons uncancelled', () => {
    render(<><GlobalDataTableSorting /><table className="data-table" data-sort-managed><thead><tr><th><button>Amount</button></th></tr></thead><tbody><tr><td>20</td></tr></tbody></table></>);
    expect(fireEvent.keyDown(screen.getByRole('button', { name: 'Amount' }), { key: 'Enter' })).toBe(true);
    expect(screen.getByRole('columnheader', { name: 'Amount' })).not.toHaveAttribute('tabindex');
  });

  it('keeps sortable legacy headers exposed as column headers', () => {
    render(
      <>
        <GlobalDataTableSorting />
        <table className="data-table">
          <thead><tr><th scope="col">Amount</th></tr></thead>
          <tbody><tr><td>20</td></tr><tr><td>10</td></tr></tbody>
        </table>
      </>,
    );

    expect(screen.getByRole('columnheader', { name: 'Amount' })).toBeInTheDocument();
  });

  it('retains the announced direction after legacy rows are sorted with the keyboard', async () => {
    render(
      <>
        <GlobalDataTableSorting />
        <table className="data-table">
          <thead><tr><th scope="col">Amount</th></tr></thead>
          <tbody><tr><td>20</td></tr><tr><td>10</td></tr></tbody>
        </table>
      </>,
    );
    const header = screen.getByText('Amount');

    fireEvent.keyDown(header, { key: 'Enter' });
    // Sorting moves DOM rows; let the real observer process those mutations.
    await act(async () => { await Promise.resolve(); });

    expect(within(screen.getByRole('table')).getAllByRole('cell').map(cell => cell.textContent)).toEqual(['10', '20']);
    expect(header).toHaveAttribute('aria-sort', 'ascending');

    fireEvent.keyDown(header, { key: ' ' });
    await act(async () => { await Promise.resolve(); });

    expect(within(screen.getByRole('table')).getAllByRole('cell').map(cell => cell.textContent)).toEqual(['20', '10']);
    expect(header).toHaveAttribute('aria-sort', 'descending');
  });

  it('preserves the sort direction and row order managed by a React table', async () => {
    function ReactSortedTable() {
      const [descending, setDescending] = useState(true);
      const values = descending ? [20, 10] : [10, 20];
      return (
        <table className="data-table">
          <thead><tr>
            <th scope="col" aria-sort={descending ? 'descending' : 'ascending'} onClick={() => setDescending(value => !value)}>
              Amount
            </th>
          </tr></thead>
          <tbody>{values.map(value => <tr key={value}><td>{value}</td></tr>)}</tbody>
        </table>
      );
    }
    render(<><GlobalDataTableSorting /><ReactSortedTable /></>);
    const header = screen.getByText('Amount');

    expect(header).toHaveAttribute('aria-sort', 'descending');
    fireEvent.click(header);
    await act(async () => { await Promise.resolve(); });

    expect(within(screen.getByRole('table')).getAllByRole('cell').map(cell => cell.textContent)).toEqual(['10', '20']);
    expect(header).toHaveAttribute('aria-sort', 'ascending');
  });
});
