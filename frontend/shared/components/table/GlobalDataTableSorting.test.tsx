import { useState, type ReactNode } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GlobalDataTableSorting } from './GlobalDataTableSorting';

function AmountHeader({ direction, onSort, label = 'Amount' }: Readonly<{ direction?: 'ascending' | 'descending'; onSort?: () => void; label?: ReactNode }>) {
  return <thead><tr><th scope="col" aria-sort={direction} onClick={onSort}>{label}</th></tr></thead>;
}

function AmountRows({ values }: Readonly<{ values: number[] }>) {
  return <tbody>{values.map(value => <tr key={value}><td>{value}</td></tr>)}</tbody>;
}

function AmountTable({ values = [20, 10], direction, onSort, managed, label }: Readonly<{ values?: number[]; direction?: 'ascending' | 'descending'; onSort?: () => void; managed?: boolean; label?: ReactNode }>) {
  return <table className="data-table" data-sort-managed={managed || undefined}><AmountHeader direction={direction} onSort={onSort} label={label} /><AmountRows values={values} /></table>;
}

describe('GlobalDataTableSorting audit regressions', () => {
  it('invalidates the announced ordering when React replaces the dataset', async () => {
    function RefreshableTable() {
      const [values, setValues] = useState([20, 10]);
      return <><button onClick={() => setValues([30, 20])}>Refresh rows</button><AmountTable values={values} /></>;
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
    render(<><GlobalDataTableSorting /><AmountTable values={[20]} managed label={<button>Amount</button>} /></>);
    expect(fireEvent.keyDown(screen.getByRole('button', { name: 'Amount' }), { key: 'Enter' })).toBe(true);
    expect(screen.getByRole('columnheader', { name: 'Amount' })).not.toHaveAttribute('tabindex');
  });

  it('keeps sortable legacy headers exposed as column headers', () => {
    render(
      <>
        <GlobalDataTableSorting />
        <AmountTable />
      </>,
    );

    expect(screen.getByRole('columnheader', { name: 'Amount' })).toBeInTheDocument();
  });

  it('retains the announced direction after legacy rows are sorted with the keyboard', async () => {
    render(
      <>
        <GlobalDataTableSorting />
        <AmountTable />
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
        <AmountTable values={values} direction={descending ? 'descending' : 'ascending'} onSort={() => setDescending(value => !value)} />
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

  it('sets up a table that mounts after the page has loaded', async () => {
    function LateTable() {
      const [shown, setShown] = useState(false);
      return <><button onClick={() => setShown(true)}>Show table</button>{shown && <AmountTable />}</>;
    }
    render(<><GlobalDataTableSorting /><LateTable /></>);

    fireEvent.click(screen.getByRole('button', { name: 'Show table' }));
    await act(async () => { await Promise.resolve(); });

    expect(screen.getByRole('columnheader', { name: 'Amount' })).toHaveAttribute('aria-sort', 'none');
  });

  it('sets up a header whose label arrives after the table rendered', async () => {
    function LateLabel() {
      const [label, setLabel] = useState<ReactNode>('');
      return <><button onClick={() => setLabel(<span>Amount</span>)}>Load label</button><AmountTable label={label} /></>;
    }
    render(<><GlobalDataTableSorting /><LateLabel /></>);
    expect(screen.getByRole('columnheader')).not.toHaveAttribute('aria-sort');

    fireEvent.click(screen.getByRole('button', { name: 'Load label' }));
    await act(async () => { await Promise.resolve(); });

    expect(screen.getByRole('columnheader', { name: 'Amount' })).toHaveAttribute('aria-sort', 'none');
  });

  it('does not rescan the document for headers when only table rows change', async () => {
    function RefreshableTable() {
      const [values, setValues] = useState([20, 10]);
      return <><button onClick={() => setValues([30, 20, 5])}>Refresh rows</button><AmountTable values={values} /></>;
    }
    render(<><GlobalDataTableSorting /><RefreshableTable /></>);
    const scan = vi.spyOn(document, 'querySelectorAll');

    fireEvent.click(screen.getByRole('button', { name: 'Refresh rows' }));
    await act(async () => { await Promise.resolve(); });

    expect(scan).not.toHaveBeenCalledWith('table.data-table thead th');
    scan.mockRestore();
  });
});
