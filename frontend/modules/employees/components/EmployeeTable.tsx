import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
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
import { employeeAvatarPath, useEmployeeAvatarUrls } from "@modules/employees/hooks/useEmployeeAvatarUrls";
import { useCommercialRecords } from "@shared/hooks/useCommercialRecords";
import {
  calcResidency,
  dayColorByThreshold,
} from "@modules/employees/lib/employeeDates";
import {
  GRID_SKELETON_IDS,
  EMPTY_DATA_PLACEHOLDER,
  UNFILTERABLE_COLUMN_KEYS,
} from "@modules/employees/lib/employeeColumns";
import type { ColKey } from "@modules/employees/types/employee.types";

import { buildColumnFilter } from "./table/EmployeeTableFilters";
import { renderEmployeeCell } from "./table/EmployeeTableRenderers";
import { EmployeeTablePagination } from "@modules/employees/components/EmployeeTablePagination";
import { EmployeeTableProvider, useEmployeeTable, type EmployeeTableContextValue } from "../context/EmployeeTableContext";




import { useTranslation } from "react-i18next";

type EmployeeDetailedTableProps = EmployeeTableContextValue;

const EMPLOYEE_COLUMN_WIDTHS: Record<ColKey, number> = {
  seq: 40,
  name: 240,
  name_en: 144,
  national_id: 116,
  job_title: 116,
  city: 80,
  phone: 104,
  nationality: 88,
  platform_apps: 116,
  commercial_record: 144,
  qiwa_contract_value: 112,
  sponsorship_status: 104,
  status: 104,
  join_date: 112,
  birth_date: 112,
  probation_end_date: 128,
  residency_combined: 112,
  health_insurance_expiry: 136,
  license_status: 96,
  license_expiry: 112,
  bank_account_number: 208,
  email: 264,
  actions: 56,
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
    className={`min-w-0 max-w-full text-xs text-muted-foreground whitespace-nowrap ${options?.className || ""}`}
    dir={options?.dir}
    title={cellText(value)}
  >
    <span className="block min-w-0 max-w-full truncate">{cellText(value)}</span>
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
  if (!col.sortable) return <span className="whitespace-normal px-1 leading-4">{label}</span>;
  return (
    <Button variant="ghost"
      type="button"
      className="flex min-w-0 items-center gap-1.5 bg-transparent px-1 text-xs text-current cursor-pointer hover:opacity-80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded"
      onClick={() => onSort(col.key)}
      title={t('sortBy', { label })}
    >
      <span className="whitespace-normal leading-4">{label}</span>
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
  const isEmail = col.key === "email";
  return (
    <th
      scope="col"
      aria-sort={ariaSortFor(col.key, sortField, sortDir)}
      className={`ta-th !px-1 select-none whitespace-nowrap ${isEmail ? "text-left" : isName ? "!px-2 text-start" : "text-center"}`}
    >
      {/* The filter trigger sits beside the label, not pinned to the cell edge, so a
          long label truncates instead of running under it or reading as the
          neighbouring column's control. In a centred column the trigger stays out of
          the centring (th-centered-control), so the label lines up with the values. */}
      <div className={isEmail ? "flex min-w-0 items-center justify-[left] gap-0.5" : headerLayoutClass(isName, Boolean(filter))}>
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
    uniqueVals,
    setColFilter,
    tableRef,
    presenceActiveRows,
    onRowEditStart,
    onRowEditEnd,
  } = useEmployeeTable();
  const { data: availableApps = [] } = useActiveApps();
  const avatarUrls = useEmployeeAvatarUrls(paginated, activeCols.some((col) => col.key === 'name'));
  const { recordNames: commercialRecordNames = [] } = useCommercialRecords();
  const tableWidth = activeCols.reduce((width, col) => width + EMPLOYEE_COLUMN_WIDTHS[col.key], 0);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const topScrollRef = useRef<HTMLDivElement>(null);
  const [topScrollWidth, setTopScrollWidth] = useState(0);

  useLayoutEffect(() => {
    const viewport = tableScrollRef.current;
    const table = tableRef.current;
    if (!viewport || !table) return;

    const measure = () => {
      setTopScrollWidth(viewport.scrollWidth > viewport.clientWidth ? viewport.scrollWidth : 0);
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(viewport);
    observer?.observe(table);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [tableRef, tableWidth]);

  useLayoutEffect(() => {
    if (topScrollRef.current && tableScrollRef.current) {
      topScrollRef.current.scrollLeft = tableScrollRef.current.scrollLeft;
    }
  }, [topScrollWidth]);

  function syncScroll(source: HTMLDivElement, target: HTMLDivElement | null) {
    if (target && target.scrollLeft !== source.scrollLeft) {
      target.scrollLeft = source.scrollLeft;
    }
  }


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
        {topScrollWidth > 0 && (
          <div
            ref={topScrollRef}
            className="employees-table-scroll-top w-full overflow-x-scroll overflow-y-hidden bg-card"
            role="region"
            aria-label={t('employeeTableScrollHint')}
            tabIndex={0}
            onScroll={(event) => syncScroll(event.currentTarget, tableScrollRef.current)}
          >
            <div aria-hidden="true" className="h-px" style={{ width: topScrollWidth }} />
          </div>
        )}
        <div
          ref={tableScrollRef}
          onScroll={(event) => syncScroll(event.currentTarget, topScrollRef.current)}
          className="employees-table-scroll w-full overflow-x-auto"
          role="region"
          aria-label={t('employeeTable')}
          aria-busy={loading}
          tabIndex={0}
        >
          <table className="employees-table text-start align-middle whitespace-nowrap" style={{ width: tableWidth, minWidth: '100%' }} ref={tableRef} aria-busy={loading}>
        <caption className="sr-only">{t('employeeTable')}</caption>
        <colgroup>
          {activeCols.map((col) => (
            <col key={col.key} style={{ width: EMPLOYEE_COLUMN_WIDTHS[col.key] }} />
          ))}
        </colgroup>
        <thead>
          <tr className="ta-thead">
            {activeCols.map((col) => {
              const isFilterable = !UNFILTERABLE_COLUMN_KEYS.has(col.key);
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
                const avatarPath = employeeAvatarPath(employee.personal_photo_url);
                const avatarUrl = avatarPath ? avatarUrls?.get(avatarPath) : undefined;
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
                        col, colIdx, emp: employee, avatarUrl,
                        globalIdx,
                        presenceUser,
                        res: residencyStatus, daysColor,
                        permissions,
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
