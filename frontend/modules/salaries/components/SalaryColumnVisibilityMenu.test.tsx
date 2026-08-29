import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import { buildSalaryTableColumns, SALARY_COLUMN_IDS } from '../lib/salaryTableColumns';
import { SalaryColumnVisibilityMenu } from './SalaryColumnVisibilityMenu';

const press = (element: HTMLElement) => {
  const pointer = { button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  fireEvent.pointerDown(element, pointer);
  fireEvent.pointerUp(element, pointer);
  fireEvent.click(element, { button: 0, detail: 1 });
};

describe('SalaryColumnVisibilityMenu', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('shows every metadata column with status and marks the rider name as mandatory', async () => {
    const columns = buildSalaryTableColumns(['Jahez'], {});
    const visibleColumnIds = new Set(columns.map((column) => column.id));
    visibleColumnIds.delete(SALARY_COLUMN_IDS.jobTitle);

    render(
      <SalaryColumnVisibilityMenu
        columns={columns}
        visibleColumnIds={visibleColumnIds}
        isRTL={false}
        onVisibilityChange={vi.fn()}
        onShowAll={vi.fn()}
        onReset={vi.fn()}
      />,
    );

    press(screen.getByRole('button', { name: 'Columns' }));

    expect(await screen.findByText('Always visible')).toBeInTheDocument();
    expect(screen.getByRole('menuitemcheckbox', { name: /Rider name/ })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('menuitemcheckbox', { name: /Job title/ })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('menuitemcheckbox', { name: /Jahez/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('supports repeated toggles plus show-all and reset without closing the menu', async () => {
    const columns = buildSalaryTableColumns([], {});
    const onVisibilityChange = vi.fn();
    const onShowAll = vi.fn();
    const onReset = vi.fn();

    render(
      <SalaryColumnVisibilityMenu
        columns={columns}
        visibleColumnIds={new Set(columns.map((column) => column.id))}
        isRTL={false}
        onVisibilityChange={onVisibilityChange}
        onShowAll={onShowAll}
        onReset={onReset}
      />,
    );

    press(screen.getByRole('button', { name: 'Columns' }));
    fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: /Job title/ }));
    await waitFor(() => expect(onVisibilityChange).toHaveBeenCalledWith(SALARY_COLUMN_IDS.jobTitle, false));
    expect(screen.getByRole('menu')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Show all'));
    fireEvent.click(screen.getByText('Reset columns'));
    await waitFor(() => {
      expect(onShowAll).toHaveBeenCalledOnce();
      expect(onReset).toHaveBeenCalledOnce();
    });
  });
});
