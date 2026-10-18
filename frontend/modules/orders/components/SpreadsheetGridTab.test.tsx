import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SpreadsheetGridTab } from './SpreadsheetGridTab';

const { confirm } = vi.hoisted(() => ({ confirm: vi.fn() }));
vi.mock('@modules/orders/hooks/useSpreadsheetGrid', () => ({
  useSpreadsheetGrid: () => {
    const [pendingMonthShift, setPendingMonthShift] = React.useState<number | null>(-1);
    return {
      pendingMonthShift, setPendingMonthShift, confirmDiscardMonthEdits: confirm,
      prevMonth: () => setPendingMonthShift(-1),
      filteredEmployees: [], allEmployeesWithAssignmentsOrOrders: [],
      apps: [], employees: [], data: {}, expandedEmp: new Set(),
      search: '', platformFilter: 'all', permissions: { can_edit: true },
      year: 2026, month: 10, days: 31, isMonthLocked: false,
      showImportDialog: false, showBulkDeleteDialog: false, showNameMappingDialog: false,
      unmatchedNames: [], importHistory: [],
    };
  },
}));
vi.mock('@shared/hooks/useAppColors', () => ({ useAppColors: () => ({ apps: [] }) }));
vi.mock('@modules/orders/components/OrdersSpreadsheetToolbar', () => ({
  OrdersSpreadsheetToolbar: () => null,
  OrdersSpreadsheetHint: () => null,
}));
vi.mock('@modules/orders/components/OrdersGridTable', () => ({ OrdersGridTable: () => null }));
vi.mock('@modules/orders/components/OrdersCellPopover', () => ({ OrdersCellPopover: () => null }));
vi.mock('@modules/orders/components/ImportPlatformDialog', () => ({ ImportPlatformDialog: () => null }));
vi.mock('@modules/orders/components/BulkDeleteOrdersDialog', () => ({ BulkDeleteOrdersDialog: () => null }));
vi.mock('@modules/orders/components/NameMappingDialog', () => ({ NameMappingDialog: () => null }));
vi.mock('@modules/orders/components/OrdersImportHistorySummary', () => ({ OrdersImportHistorySummary: () => null }));
vi.mock('@modules/orders/components/TelegramOrdersSendDialog', () => ({ TelegramOrdersSendDialog: () => null }));

describe('SpreadsheetGridTab unsaved changes', () => {
  it('offers a localized dialog and cancels or confirms discard', () => {
    const { unmount } = render(<SpreadsheetGridTab />);
    expect(screen.getByRole('alertdialog')).toHaveTextContent('تجاهل تعديلات الشهر؟');
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
    unmount();
    render(<SpreadsheetGridTab />);
    fireEvent.click(screen.getByRole('button', { name: 'تجاهل التغييرات' }));
    expect(confirm).toHaveBeenCalledOnce();
  });
});
