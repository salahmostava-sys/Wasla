import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import type { ColKey } from '@modules/employees/types/employee.types';
import { EmployeeActionsBar } from './EmployeeActionsBar';

describe('EmployeeActionsBar', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('renders every table tool in one toolbar without a duplicate page header', () => {
    render(
      <EmployeeActionsBar
        actionLoading={false}
        permissions={{ can_edit: true }}
        onExport={vi.fn()}
        onDownloadTemplate={vi.fn()}
        onPrint={vi.fn()}
        onImportFile={vi.fn()}
        visibleCols={new Set<ColKey>(['name'])}
        setVisibleCols={vi.fn()}
        onAddEmployee={vi.fn()}
        onManageCommercialRecords={vi.fn()}
        isUploading={false}
        uploadReport={null}
        setUploadReport={vi.fn()}
        uploadProgress={0}
        uploadLiveStats={{ processedNames: 0, totalNames: 0, currentName: '' }}
        hasActiveFilters={false}
        colFilters={{}}
        setColFilter={vi.fn()}
        setColFilters={vi.fn()}
      />,
    );

    const toolbar = screen.getByRole('region', { name: 'Employees table toolbar' });
    const search = within(toolbar).getByRole('searchbox', { name: 'Search employees...' });
    const searchLayout = search.closest('.sm\\:min-w-56');
    expect(search).toBeVisible();
    expect(searchLayout).toHaveClass('w-full', 'sm:w-60', 'lg:w-72');
    expect(searchLayout?.parentElement).toHaveClass('lg:flex-nowrap');
    const filesButton = within(toolbar).getByRole('button', { name: 'File and data actions' });
    const detachedActions = filesButton.closest('.sm\\:ms-auto');
    expect(filesButton).toBeVisible();
    expect(detachedActions).toContainElement(within(toolbar).getByRole('button', { name: 'Add Employee' }));
    expect(within(toolbar).getByRole('button', { name: 'Columns' })).toBeVisible();
    expect(within(toolbar).getByRole('button', { name: 'Commercial Records' })).toBeVisible();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });
});
