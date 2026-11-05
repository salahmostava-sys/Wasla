import React, { useMemo } from "react";
import { parseISO, format } from "date-fns";
import { Users } from "lucide-react";
import { Button } from "@shared/components/ui/button";
import { SkeletonTableRows } from "@shared/components/ui/skeleton";
import {
  SortIcon,
} from "@modules/employees/components/EmployeesViewParts";
import { ColumnFilterPopover } from "@shared/components/table/ColumnFilterPopover";
import {
  cityLabel,
  DEFAULT_EMPLOYEE_CITY_OPTIONS,
} from "@modules/employees/lib/employeeCity";
import {
  InlineInputEditor,
} from "@modules/employees/components/EmployeeInlineEditors";
import { useActiveApps } from "@modules/employees/hooks/useActiveApps";
import { useCommercialRecords } from "@shared/hooks/useCommercialRecords";
import {
  calcResidency,
  dayColorByThreshold,
} from "@modules/employees/lib/employeeDates";
import {
  GRID_SKELETON_IDS,
  EMPTY_DATA_PLACEHOLDER,
} from "@modules/employees/lib/employeeColumns";
import type { ColKey } from "@modules/employees/types/employee.types";

import { buildColumnFilter } from "./table/EmployeeTableFilters";
import { renderEmployeeCell } from "./table/EmployeeTableRenderers";
import { EmployeeTablePagination } from "@modules/employees/components/EmployeeTablePagination";
import { EmployeeTableProvider, useEmployeeTable, type EmployeeTableContextValue } from "../context/EmployeeTableContext";




import { useTranslation } from "react-i18next";

type EmployeeDetailedTableProps = EmployeeTableContextValue;

const EMPLOYEE_COLUMN_WIDTHS: Partial<Record<ColKey, string>> = {
  seq: "44px",
  name: "168px",
  name_en: "150px",
  national_id: "164px",
  job_title: "160px",
  city: "112px",
  phone: "128px",
  nationality: "116px",
  platform_apps: "132px",
  commercial_record: "148px",
  qiwa_contract_value: "144px",
  sponsorship_status: "124px",
  status: "140px",
  join_date: "144px",
  birth_date: "132px",
  probation_end_date: "160px",
  residency_combined: "136px",
  health_insurance_expiry: "176px",
  license_status: "116px",
  license_expiry: "140px",
  bank_account_number: "150px",
  email: "190px",
  actions: "72px",
};

const emptyCell = (
  <span className="text-muted-foreground/60">{EMPTY_DATA_PLACEHOLDER}</span>
);
const cellText = (value?: string | null) => value || EMPTY_DATA_PLACEHOLDER;
const buildTextOptions = (values: string[], currentValue?: string | null) =>
  Array.from(new Set([...values, currentValue || ""].filter(Boolean))).map(
    (value) => ({ value, label: value }),
  );
const formatDateCell = (value?: string | null) =>
  value ? format(parseISO(value), "yyyy-MM-dd") : EMPTY_DATA_PLACEHOLDER;
const renderTextValue = (
  value?: string | null,
  options?: Readonly<{ dir?: "rtl" | "ltr" | "auto"; className?: string }>,
) => (
  <span
    className={`text-xs text-muted-foreground whitespace-nowrap ${options?.className || ""}`}
    dir={options?.dir}
  >
    {cellText(value)}
  </span>
);

type TableState = EmployeeTableContextValue;
type ColumnHeaderProps = Readonly<{
  col: TableState["activeCols"][number];
  sortField: TableState["sortField"];
  sortDir: TableState["sortDir"];
  onSort: TableState["handleSort"];
  /** The column's filter panel; null for columns that cannot be filtered. */
  filter: React.ReactNode;
  filterActive: boolean;
  onClearFilter: () => void;
}>;

function ariaSortFor(key: string, sortField: TableState["sortField"], sortDir: TableState["sortDir"]) {
  if (sortField !== key) return "none";
  return sortDir === "asc" ? "ascending" : "descending";
}

function ColumnHeaderLabel({ col, sortField, sortDir, onSort }: Omit<ColumnHeaderProps, "filter" | "filterActive" | "onClearFilter">) {
  const { t } = useTranslation();
  const label = t(col.labelKey);
  if (!col.sortable) return <span className="truncate px-1">{label}</span>;
  return (
    <Button variant="ghost"
      type="button"
      className="flex min-w-0 items-center gap-1.5 bg-transparent px-1 text-xs text-current cursor-pointer hover:opacity-80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded"
      onClick={() => onSort(col.key)}
      title={t('sortBy', { label })}
    >
      <span className="truncate">{label}</span>
      {sortField === col.key && (
        <span className="flex-shrink-0 flex items-center justify-center">
          <SortIcon field={col.key} sortField={sortField} sortDir={sortDir} />
        </span>
      )}
    </Button>
  );
}

function headerLayoutClass(isName: boolean, hasFilter: boolean) {
  if (isName) return "flex min-w-0 items-center justify-start gap-0.5";
  if (hasFilter) return "th-centered-control";
  return "flex min-w-0 items-center justify-center gap-0.5";
}

function EmployeeColumnHeader({ filter, filterActive, onClearFilter, ...labelProps }: ColumnHeaderProps) {
  const { t } = useTranslation();
  const { col, sortField, sortDir } = labelProps;
  const isName = col.key === "name";
  return (
    <th
      scope="col"
      aria-sort={ariaSortFor(col.key, sortField, sortDir)}
      className={`ta-th !px-1 select-none whitespace-nowrap text-center ${isName ? "!px-2 text-start" : ""}`}
    >
      {/* The filter trigger sits beside the label, not pinned to the cell edge, so a
          long label truncates instead of running under it or reading as the
          neighbouring column's control. In a centred column the trigger stays out of
          the centring (th-centered-control), so the label lines up with the values. */}
      <div className={headerLayoutClass(isName, Boolean(filter))}>
        <ColumnHeaderLabel {...labelProps} />
        {filter ? (
          <span className="flex shrink-0 items-center justify-center">
            <ColumnFilterPopover label={t(col.labelKey)} active={filterActive} onClear={onClearFilter}>
              {filter}
            </ColumnFilterPopover>
          </span>
        ) : null}
      </div>
    </th>
  );
}

function EmployeeDetailedTableInner() {
  const { t } = useTranslation();
  const {
    activeCols,
    colFilters,
    sortField,
    sortDir,
    handleSort,
    paginated,
    filteredCount,
    loading,
    hasNoPaginatedRows,
    page,
    setPage,
    pageSize,
    setPageSize,
    totalPages,
    saveField,
    setStatusDateDialog,
    setStatusDate,
    setSelectedEmployee,
    setEditEmployee,
    setShowAddModal,
    setDeleteEmployee,
    permissions,
    canEditPlatforms,
    uniqueVals,
    setColFilter,
    tableRef,
    presenceActiveRows,
    onRowEditStart,
    onRowEditEnd,
  } = useEmployeeTable();
  const { data: availableApps = [] } = useActiveApps();
  const { recordNames: commercialRecordNames = [] } = useCommercialRecords();

  const cityOptions = useMemo(
    () =>
      Array.from(new Set([...DEFAULT_EMPLOYEE_CITY_OPTIONS, ...uniqueVals.city]))
        .map((value) => ({ value, label: cityLabel(value, value) })),
    [uniqueVals.city],
  );

  const renderEditableTextCell = (
    employeeId: string,
    field: "name_en",
    value?: string | null,
    options?: Readonly<{
      dir?: "rtl" | "ltr" | "auto";
      className?: string;
      placeholder?: string;
    }>,
  ) => {
    const display = renderTextValue(value, options);
    if (!permissions.can_edit) return display;
    return (
      <InlineInputEditor
        ariaLabel={`${t('edit')} ${options?.placeholder || field}`}
        value={value || ""}
        dir={options?.dir || "auto"}
        placeholder={options?.placeholder}
        onSave={(nextValue) => saveField(employeeId, { field, value: nextValue })}
        renderDisplay={() => display}
      />
    );
  };

  return (
    <>
      <p className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground md:hidden">
        <span aria-hidden="true">↔</span>
        {t('employeeTableScrollHint')}
      </p>
      <div className="ta-table-wrap employees-table-wrap w-full rounded-xl border border-border/70 bg-card shadow-2xs">
        <div
          className="employees-table-scroll w-full overflow-x-auto [scrollbar-width:thin]"
          role="region"
          aria-label={t('employeeTable')}
          aria-busy={loading}
          tabIndex={0}
        >
          <table className="employees-table text-start align-middle whitespace-nowrap" ref={tableRef} aria-busy={loading}>
        <caption className="sr-only">{t('employeeTable')}</caption>
        <colgroup>
          {activeCols.map((col) => (
            <col key={col.key} style={{ width: EMPLOYEE_COLUMN_WIDTHS[col.key] ?? "120px" }} />
          ))}
        </colgroup>
        <thead>
          <tr className="ta-thead">
            {activeCols.map((col) => {
              const isFilterable = !["seq", "actions"].includes(col.key);
              return (
                <EmployeeColumnHeader
                  key={col.key}
                  col={col}
                  sortField={sortField}
                  sortDir={sortDir}
                  onSort={handleSort}
                  filter={isFilterable
                    ? buildColumnFilter({
                        col,
                        colFilters,
                        cityOptions,
                        availableApps,
                        commercialRecordNames,
                        uniqueVals,
                        setColFilter,
                        t,
                      })
                    : null}
                  filterActive={Boolean(colFilters[col.key])}
                  onClearFilter={() => setColFilter(col.key, "")}
                />
              );
            })}
          </tr>
        </thead>

          <tbody>
            {loading && (
              <SkeletonTableRows
                rows={GRID_SKELETON_IDS.length}
                columns={activeCols.length}
                barClassName="max-w-none"
              />
            )}
            {!loading && hasNoPaginatedRows && (
              <tr>
                <td colSpan={activeCols.length} className="ta-td !px-1">
                  <div className="flex flex-col items-center gap-2 text-muted-foreground">
                    <Users size={40} className="opacity-60" aria-hidden />
                    <p className="font-medium">{t('noResults')}</p>
                    <p className="text-xs">
                      {t('changeFiltersOrAddEmployee')}
                    </p>
                  </div>
                </td>
              </tr>
            )}
            {!loading &&
              !hasNoPaginatedRows &&
              paginated.map((employee, rowIndex) => {
                const residencyStatus = calcResidency(employee.residency_expiry);
                const daysColor = dayColorByThreshold(residencyStatus.days);
                const globalIdx = (page - 1) * pageSize + rowIndex + 1;
                const presenceUser = presenceActiveRows?.get(employee.id);
                return (
                  <tr
                    key={employee.id}
                    className={`group border-b border-border/30 hover:bg-muted/20 transition-colors ${presenceUser ? 'ring-1 ring-inset' : ''}`}
                    style={presenceUser ? { '--ring-color': presenceUser.color, ringColor: presenceUser.color } as React.CSSProperties : undefined}
                    onFocusCapture={() => onRowEditStart?.(employee.id)}
                    onBlurCapture={(e) => {
                      // Only fire onRowEditEnd if focus left the row entirely
                      if (!e.currentTarget.contains(e.relatedTarget)) {
                        onRowEditEnd?.();
                      }
                    }}
                  >
                    {activeCols.map((col, colIdx) => {
                      return renderEmployeeCell({
                        col, colIdx, emp: employee,
                        globalIdx,
                        presenceUser,
                        res: residencyStatus, daysColor,
                        permissions,
                        canEditPlatforms,
                        cityOptions,
                        uniqueVals,
                        emptyCell,
                        saveField,
                        availableApps,
                        setStatusDateDialog,
                        setStatusDate,
                        setSelectedEmployee,
                        setEditEmployee,
                        setShowAddModal,
                        setDeleteEmployee,
                        renderTextValue,
                        renderEditableTextCell,
                        formatDateCell,
                        buildTextOptions,
                        t,
                      });
                    })}
                  </tr>
                );
              })}
          </tbody>
          </table>
        </div>

        {!loading && (
          <EmployeeTablePagination
            page={page}
            setPage={setPage}
            pageSize={pageSize}
            setPageSize={setPageSize}
            totalPages={totalPages}
            filteredCount={filteredCount}
          />
        )}
      </div>
    </>
  );
}

export const EmployeeDetailedTable = React.memo((props: Readonly<EmployeeDetailedTableProps>) => {
  return (
    <EmployeeTableProvider value={props}>
      <EmployeeDetailedTableInner />
    </EmployeeTableProvider>
  );
});
