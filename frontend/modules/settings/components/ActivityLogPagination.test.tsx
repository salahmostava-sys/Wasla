import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  ActivityLogPagination,
  isActivityLogPageSize,
} from './ActivityLogPagination';

const baseProps = {
  page: 1,
  pageSize: 25,
  totalCount: 75,
  isRTL: true,
  onPageChange: vi.fn(),
  onPageSizeChange: vi.fn(),
};

describe('ActivityLogPagination', () => {
  it('reports the visible range and supports every navigation shortcut', () => {
    const onPageChange = vi.fn();
    render(<ActivityLogPagination {...baseProps} onPageChange={onPageChange} />);

    expect(screen.getByText('26–50')).toBeInTheDocument();
    expect(screen.getByText('75')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'الصفحة الأولى' }));
    fireEvent.click(screen.getByRole('button', { name: 'الصفحة السابقة' }));
    fireEvent.click(screen.getByRole('button', { name: 'الصفحة التالية' }));
    fireEvent.click(screen.getByRole('button', { name: 'الصفحة الأخيرة' }));

    expect(onPageChange.mock.calls.map(([page]) => page)).toEqual([0, 0, 2, 2]);
  });

  it('clamps typed page numbers and restores the current page for invalid input', () => {
    const onPageChange = vi.fn();
    render(<ActivityLogPagination {...baseProps} onPageChange={onPageChange} />);
    const pageInput = screen.getByRole('spinbutton', { name: 'رقم الصفحة' });

    fireEvent.change(pageInput, { target: { value: '' } });
    fireEvent.blur(pageInput);
    expect(pageInput).toHaveValue(2);
    expect(onPageChange).not.toHaveBeenCalled();

    fireEvent.change(pageInput, { target: { value: '99' } });
    fireEvent.keyDown(pageInput, { key: 'Enter' });
    expect(pageInput).toHaveValue(3);

    fireEvent.change(pageInput, { target: { value: '0' } });
    fireEvent.blur(pageInput);
    expect(pageInput).toHaveValue(1);
    expect(onPageChange.mock.calls.map(([page]) => page)).toEqual([2, 0]);
  });

  it('shows an empty range and disables navigation when there are no records', () => {
    render(
      <ActivityLogPagination
        {...baseProps}
        page={0}
        totalCount={0}
        isRTL={false}
      />,
    );

    expect(screen.getByText('0–0')).toBeInTheDocument();
    for (const label of ['الصفحة الأولى', 'الصفحة السابقة', 'الصفحة التالية', 'الصفحة الأخيرة']) {
      expect(screen.getByRole('button', { name: label })).toBeDisabled();
    }
  });

  it('changes the number of rows through the visible page-size selector', async () => {
    const onPageSizeChange = vi.fn();
    render(<ActivityLogPagination {...baseProps} onPageSizeChange={onPageSizeChange} />);

    fireEvent.click(screen.getByRole('button', { name: /عدد السجلات في الصفحة/ }));
    fireEvent.click(await screen.findByRole('option', { name: '50' }));

    expect(onPageSizeChange).toHaveBeenCalledWith(50);
  });
});

describe('isActivityLogPageSize', () => {
  it.each([
    [25, true],
    [50, true],
    [100, true],
    [10, false],
    ['25', false],
    [null, false],
  ])('classifies %j as %s', (value, expected) => {
    expect(isActivityLogPageSize(value)).toBe(expected);
  });
});
