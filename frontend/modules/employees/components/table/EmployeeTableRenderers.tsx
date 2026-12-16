import { EMPLOYEE_STATUSES } from '@shared/constants/employeeStatus';
import React from "react";
import { differenceInDays, parseISO } from "date-fns";
import { Eye, Edit, Trash2, MoreVertical } from "lucide-react";
import { Button } from "@shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@shared/components/ui/dropdown-menu";
import {
  CityBadges,
  LicenseBadge,
  SponsorBadge,
  StatusBadge,
  EmployeeAvatar,
} from "@modules/employees/components/EmployeesViewParts";
import { getEmployeeCities } from "@modules/employees/lib/employeeUtils";
import {
  InlineMultiSelectEditor,
  InlineSelectEditor,
} from "@modules/employees/components/EmployeeInlineEditors";
import { getSaudiBankName, getSaudiBankColor } from "@shared/lib/banks";
import { formatCurrency, todayISO } from "@shared/lib/formatters";
import { normalizeEmployeeBankAccount, normalizeEmployeeEmail } from '@shared/lib/employeeContactFormatting';
import {
  dayColorByThreshold,
  probationColor,
} from "@modules/employees/lib/employeeDates";
import { EMPTY_DATA_PLACEHOLDER } from "@modules/employees/lib/employeeColumns";
import type { Employee, ColumnDef } from "@modules/employees/types/employee.types";
import type { TFunction } from "i18next";
import type { EmployeeAppOption, InlineEmployeeFieldUpdate } from "@services/employeeService";
import type { EmployeeTableContextValue } from '@modules/employees/context/EmployeeTableContext';
import { ColorBadge } from '@shared/components/ui/ColorBadge';
import { readablePlatformText } from '@shared/lib/colorContrast';

export type CellContext = {
  avatarUrl?: string;
  col: ColumnDef;
  colIdx: number;
  emp: Employee;
  globalIdx: number;
  presenceUser?: { userId: string; name: string; color: string };
  res: { days: number | null };
  daysColor: string;
  permissions: { can_edit: boolean; can_delete: boolean };
  cityOptions: { value: string; label: string }[];
  uniqueVals: { job_title: string[]; nationality: string[]; sponsorship_status: string[]; license_status: string[]; status: string[]; city: string[] };
  emptyCell: React.ReactNode;
  saveField: (id: string, update: InlineEmployeeFieldUpdate) => Promise<void>;
  availableApps: EmployeeAppOption[];
  setStatusDateDialog: EmployeeTableContextValue['setStatusDateDialog'];
  setStatusDate: EmployeeTableContextValue['setStatusDate'];
  setSelectedEmployee: React.Dispatch<React.SetStateAction<string | null>>;
  setEditEmployee: React.Dispatch<React.SetStateAction<Employee | null>>;
  setShowAddModal: React.Dispatch<React.SetStateAction<boolean>>;
  setDeleteEmployee: React.Dispatch<React.SetStateAction<Employee | null>>;
  renderTextValue: (value?: string | null, options?: Readonly<{ dir?: "rtl" | "ltr" | "auto"; className?: string }>) => React.ReactNode;
  renderEditableTextCell: (employeeId: string, field: "name_en", value?: string | null, options?: Readonly<{ dir?: "rtl" | "ltr" | "auto"; className?: string; placeholder?: string }>) => React.ReactNode;
  formatDateCell: (value?: string | null) => string;
  buildTextOptions: (values: string[], currentValue?: string | null) => { value: string; label: string }[];
  t: TFunction;
};

function renderSeqCell(ctx: CellContext): React.ReactNode {
  const { colIdx, globalIdx, presenceUser } = ctx;
  return (
    <td key="seq" className={`ta-td !px-1 text-center font-semibold text-muted-foreground tabular-nums ${presenceUser ? "relative" : ""}`}>
      {globalIdx}
      {colIdx === 0 && presenceUser && (
        <span className="absolute -top-2.5 start-1 z-30 rounded px-1.5 py-0 text-xs font-medium text-white whitespace-nowrap shadow-sm" style={{ backgroundColor: presenceUser.color }}>
          {presenceUser.name}
        </span>
      )}
    </td>
  );
}

function renderNameCell(ctx: CellContext): React.ReactNode {
  const { emp, setSelectedEmployee } = ctx;
  return (
    <td key="name" className="ta-td !px-1 align-middle text-start">
      <Button variant="ghost" type="button"
        onClick={() => setSelectedEmployee(emp.id)}
        className="flex h-auto min-h-9 items-center justify-start gap-2 text-xs sm:text-sm font-semibold text-foreground transition-colors hover:text-primary text-start px-2 py-1 w-full"
      >
        <span className="shrink-0"><EmployeeAvatar signedUrl={ctx.avatarUrl} name={emp.name} /></span>
        {/* Full name, never truncated: a name longer than the column wraps to a second line. */}
        <span dir="auto" className="min-w-0 whitespace-normal break-words leading-snug">{emp.name}</span>
      </Button>
    </td>
  );
}

function renderPlatformAppsCell(ctx: CellContext): React.ReactNode {
  const { emp, emptyCell, permissions, availableApps, saveField, t } = ctx;
  const renderDisplay = () => (
      <div className="flex min-h-[22px] items-center justify-center gap-1 flex-wrap">
        {emp.platform_apps?.length
          ? emp.platform_apps.map((app) => (
              <ColorBadge
                key={app.id}
                label={app.name}
                bg={app.brand_color}
                fg={app.brand_color ? readablePlatformText(app.brand_color, app.text_color) : app.text_color}
                className="max-w-full whitespace-normal rounded px-1.5 py-0 text-center leading-tight"
              />
            ))
          : emptyCell}
      </div>
  );
  // Keep existing assignments selectable even when a platform is inactive.
  const apps = [...availableApps, ...(emp.platform_apps ?? []).filter(app => !availableApps.some(option => option.id === app.id))];
  return (
    <td key="platform_apps" className="ta-td !px-1">
      {permissions.can_edit ? (
        <InlineMultiSelectEditor
          label={t('platform')}
          values={(emp.platform_apps ?? []).map(app => app.id)}
          canRemoveExisting={permissions.can_delete}
          options={apps.map(app => ({ value: app.id, label: app.name }))}
          onSave={ids => saveField(emp.id, { field: 'platform_apps', value: apps.filter(app => ids.includes(app.id)) })}
          renderDisplay={renderDisplay}
        />
      ) : renderDisplay()}
    </td>
  );
}

function renderResidencyCell(ctx: CellContext): React.ReactNode {
  const { emp, res, daysColor, formatDateCell, emptyCell, t } = ctx;
  return (
    <td key="residency_combined" className="ta-td !px-1">
      <div className="flex min-h-[22px] items-center justify-center">
        {emp.residency_expiry ? (
          <div className="flex flex-col items-center gap-0.5">
            <span className="text-xs text-muted-foreground">{formatDateCell(emp.residency_expiry)}</span>
            {res.days !== null && (
              <span className={`text-xs font-medium ${daysColor}`}>
                {res.days >= 0
                  ? t('remainingDays', { count: res.days })
                  : t('expiredDaysAgo', { count: Math.abs(res.days) })}
              </span>
            )}
          </div>
        ) : emptyCell}
      </div>
    </td>
  );
}

function renderSponsorshipCell(ctx: CellContext): React.ReactNode {
  const { emp, permissions, saveField, setStatusDateDialog, setStatusDate, t } = ctx;
  const options = [
    { value: 'sponsored', label: t('sponsored') },
    { value: 'not_sponsored', label: t('notSponsored') },
    { value: 'absconded', label: t('absconded') },
    { value: 'terminated', label: t('terminated') },
  ];
  const renderDisplay = () => <SponsorBadge status={emp.sponsorship_status} />;
  return (
    <td key="sponsorship_status" className="ta-td !px-1">
      {permissions.can_edit ? (
        <InlineSelectEditor
          value={emp.sponsorship_status ?? ''}
          options={options}
          onSave={async status => {
            if (status === emp.sponsorship_status) return;
            if (status === 'absconded' || status === 'terminated') {
              setStatusDate(todayISO());
              setStatusDateDialog({ emp, newStatus: status, label: t(status) });
              return;
            }
            await saveField(emp.id, { field: 'sponsorship_status', value: status });
          }}
          renderDisplay={renderDisplay}
        />
      ) : <div className="flex min-h-[22px] items-center justify-center">{renderDisplay()}</div>}
    </td>
  );
}

function renderEmployeeStatusCell({ emp, permissions, saveField, t }: CellContext) {
  const renderDisplay = () => <StatusBadge status={emp.status} />;
  return (
    <td key="status" className="ta-td !px-1">
      {permissions.can_edit ? (
        <InlineSelectEditor
          value={emp.status}
          options={EMPLOYEE_STATUSES.map(value => ({ value, label: t(value) }))}
          onSave={async value => {
            if (value !== emp.status) await saveField(emp.id, { field: 'status', value });
          }}
          renderDisplay={renderDisplay}
        />
      ) : <div className="flex min-h-[22px] items-center justify-center">{renderDisplay()}</div>}
    </td>
  );
}

function renderProbationCell(ctx: CellContext): React.ReactNode {
  const { emp, formatDateCell, emptyCell, t } = ctx;
  const probDays = emp.probation_end_date ? differenceInDays(parseISO(emp.probation_end_date), new Date()) : null;
  return (
    <td key="probation_end_date" className="ta-td !px-1">
      <div className="flex min-h-[22px] items-center justify-center">
        {emp.probation_end_date ? (
          <div className="flex flex-col items-center gap-0.5">
            <span className="text-xs text-muted-foreground">{formatDateCell(emp.probation_end_date)}</span>
            {probDays !== null && (
              <span className={`text-xs font-medium ${probationColor(probDays)}`}>
                {probDays < 0 ? t('probationEnded') : t('remainingDays', { count: probDays })}
              </span>
            )}
          </div>
        ) : emptyCell}
      </div>
    </td>
  );
}

function renderExpiryDateCell(key: string, field: string, ctx: CellContext): React.ReactNode {
  const { emp, formatDateCell, emptyCell, t } = ctx;
  const expiry = emp[field as keyof Employee] as string | null;
  const days = expiry ? differenceInDays(parseISO(expiry), new Date()) : null;
  const color = dayColorByThreshold(days);
  return (
    <td key={key} className="ta-td !px-1">
      <div className="flex min-h-[22px] items-center justify-center">
        {expiry ? (
          <div className="flex flex-col items-center gap-0.5">
            <span className={`text-xs ${color}`}>{formatDateCell(expiry)}</span>
            {days !== null && (() => {
                let expiryKey = 'remainingDays';
                if (days < 0) {
                  expiryKey = key === 'health_insurance_expiry' ? 'expiredDaysAgoMasculine' : 'expiredDaysAgo';
                }
                return (
                  <span className={`text-xs ${color}`}>
                    {t(expiryKey, { count: Math.abs(days) })}
                  </span>
                );
              })()}
          </div>
        ) : emptyCell}
      </div>
    </td>
  );
}

function renderActionsCell(ctx: CellContext): React.ReactNode {
  const { emp, permissions, setSelectedEmployee, setEditEmployee, setShowAddModal, setDeleteEmployee, t } = ctx;
  return (
    // `.employees-table .ta-td` start-aligns every cell and outranks a plain utility.
    <td key="actions" className="ta-td !px-1 !text-center">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            aria-label={t('employeeRowActions', { name: emp.name })}
            className="h-11 w-11 p-0 text-muted-foreground hover:text-foreground hover:bg-muted/80 rounded-lg inline-flex items-center justify-center sm:h-7 sm:w-7"
          >
            <MoreVertical size={15} aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setSelectedEmployee(emp.id)}>
            <Eye size={14} className="me-2" /> {t('viewProfile')}
          </DropdownMenuItem>
          {permissions.can_edit && (
            <DropdownMenuItem onClick={() => { setEditEmployee(emp); setShowAddModal(true); }}>
              <Edit size={14} className="me-2" /> {t('editData')}
            </DropdownMenuItem>
          )}
          {permissions.can_delete && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setDeleteEmployee(emp)} className="text-destructive focus:text-destructive">
                <Trash2 size={14} className="me-2 text-destructive" /> {t('deleteEmployee')}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </td>
  );
}

function renderJobTitleCell(ctx: CellContext): React.ReactNode {
  const { emp, renderTextValue } = ctx;
  return (
    <td key="job_title" className="ta-td !px-1">
      <div className="flex min-h-[22px] items-center justify-center">{renderTextValue(emp.job_title)}</div>
    </td>
  );
}

function renderCityCell(ctx: CellContext): React.ReactNode {
  const { emp, permissions, cityOptions, saveField } = ctx;
  const onSaveCities = (nextValues: string[]) => {
    const ordered = cityOptions.map((o) => o.value).filter((v) => nextValues.includes(v));
    return saveField(emp.id, { field: "city", value: ordered[0] ?? null, cities: ordered });
  };
  return (
    <td key="city" className="ta-td !px-1">
      {permissions.can_edit ? (
        <InlineMultiSelectEditor
          values={getEmployeeCities(emp)}
          options={cityOptions}
          onSave={onSaveCities}
          renderDisplay={() => (
            <div className="group/editable flex items-center justify-center gap-1 cursor-pointer rounded-md px-1 py-0.5 hover:bg-muted/70 transition-colors">
              <CityBadges cities={emp.cities} city={emp.city} />
            </div>
          )}
        />
      ) : <CityBadges cities={emp.cities} city={emp.city} />}
    </td>
  );
}

function renderNationalityCell(ctx: CellContext): React.ReactNode {
  const { emp, permissions, uniqueVals, buildTextOptions, renderTextValue, saveField, t } = ctx;
  const options = [{ value: "", label: t('unspecified') }, ...buildTextOptions(uniqueVals.nationality, emp.nationality)];
  return (
    <td key="nationality" className="ta-td !px-1">
      {permissions.can_edit ? (
        <InlineSelectEditor
          value={emp.nationality || ""}
          options={options}
          onSave={(nextValue) => saveField(emp.id, { field: "nationality", value: nextValue })}
          renderDisplay={() => (
            <div className="group/editable flex items-center justify-center cursor-pointer rounded-md px-1.5 py-0.5 hover:bg-muted/70 transition-colors">
              {renderTextValue(emp.nationality)}
            </div>
          )}
        />
      ) : renderTextValue(emp.nationality)}
    </td>
  );
}

function renderCommercialRecordCell(ctx: CellContext): React.ReactNode {
  const { emp, renderTextValue } = ctx;
  return (
    <td key="commercial_record" className="ta-td !px-1">
      <div className="flex min-h-[22px] items-center justify-center">{renderTextValue(emp.commercial_record)}</div>
    </td>
  );
}

/** Render a date without adding expiry indicators to ordinary dates. */
function renderDateCell(ctx: CellContext, field: 'join_date' | 'birth_date'): React.ReactNode {
  const { emp, formatDateCell, emptyCell, renderTextValue } = ctx;
  return <td key={field} className="ta-td !px-1"><div className="flex min-h-[22px] items-center justify-center">{emp[field] ? renderTextValue(formatDateCell(emp[field]), { dir: "ltr" }) : emptyCell}</div></td>;
}

/** Display the normalized account together with its detected bank. */
function renderBankAccountCell(ctx: CellContext): React.ReactNode {
  const { emp, renderTextValue } = ctx;
  const accountNumber = normalizeEmployeeBankAccount(emp.bank_account_number ?? '');
  const bankName = getSaudiBankName(accountNumber);
  const bankColor = getSaudiBankColor(accountNumber);
  return (
    <td key="bank_account_number" className="ta-td employee-ltr-cell !px-1">
      <div className="flex w-full min-w-0 flex-col items-center justify-center text-center">
        {renderTextValue(accountNumber, { dir: "ltr", className: "employee-ltr-value tabular-nums" })}
        {bankName && <span className={`block max-w-full truncate text-xs font-medium mt-0.5 ${bankColor}`}>{bankName}</span>}
      </div>
    </td>
  );
}

/** Preserve zero contract values in the currency display. */
function renderQiwaContractCell(ctx: CellContext): React.ReactNode {
  const { emp, emptyCell, renderTextValue } = ctx;
  const value = emp.qiwa_contract_value;
  return (
    <td key="qiwa_contract_value" className="ta-td employee-ltr-cell !px-1">
      <div className="flex min-h-[22px] items-center justify-center">
        {value === null || value === undefined ? emptyCell : renderTextValue(formatCurrency(value), {
          dir: 'ltr', className: 'employee-ltr-value tabular-nums',
        })}
      </div>
    </td>
  );
}

/** Keep the displayed email and mailto destination in the same normalized form. */
function renderEmailCell(ctx: CellContext): React.ReactNode {
  const { emp, emptyCell } = ctx;
  return (
    <td key="email" className="ta-td employee-email-cell !px-1">
      {/* Clipped to the cell (full address on hover) so a long email never spills
          over the neighbouring bank-account or actions column. */}
      {emp.email ? (
        <a
          dir="ltr"
          href={`mailto:${normalizeEmployeeEmail(emp.email)}`}
          title={normalizeEmployeeEmail(emp.email)}
          className="employee-ltr-value text-primary hover:underline text-xs"
        >
          <span className="block min-w-0 truncate">{normalizeEmployeeEmail(emp.email)}</span>
        </a>
      ) : emptyCell}
    </td>
  );
}

// A renderer per column keeps dispatch independent of the number of columns.
const EMPLOYEE_CELL_RENDERERS: Record<ColumnDef['key'], (ctx: CellContext) => React.ReactNode> = {
  seq: renderSeqCell,
  name: renderNameCell,
  name_en: ({ emp, renderEditableTextCell, t }) => <td key="name_en" className="ta-td employee-ltr-cell !px-1">{renderEditableTextCell(emp.id, "name_en", emp.name_en, { dir: "ltr", className: "employee-ltr-value", placeholder: t('englishNamePlaceholder') })}</td>,
  national_id: ({ emp, renderTextValue }) => <td key="national_id" className="ta-td employee-ltr-cell !px-1">{renderTextValue(emp.national_id, { dir: "ltr", className: "employee-ltr-value employee-ltr-value-centered tabular-nums" })}</td>,
  phone: ({ emp, renderTextValue }) => <td key="phone" className="ta-td employee-ltr-cell !px-1"><div className="flex min-h-[22px] items-center justify-center">{renderTextValue(emp.phone, { dir: "ltr", className: "employee-ltr-value employee-ltr-value-centered" })}</div></td>,
  email: renderEmailCell,
  job_title: renderJobTitleCell,
  city: renderCityCell,
  nationality: renderNationalityCell,
  platform_apps: renderPlatformAppsCell,
  commercial_record: renderCommercialRecordCell,
  residency_combined: renderResidencyCell,
  sponsorship_status: renderSponsorshipCell,
  status: renderEmployeeStatusCell,
  license_status: ({ emp }) => <td key="license_status" className="ta-td !px-1"><div className="flex min-h-[22px] items-center justify-center"><LicenseBadge status={emp.license_status} /></div></td>,
  join_date: ctx => renderDateCell(ctx, 'join_date'),
  birth_date: ctx => renderDateCell(ctx, 'birth_date'),
  probation_end_date: renderProbationCell,
  health_insurance_expiry: ctx => renderExpiryDateCell('health_insurance_expiry', 'health_insurance_expiry', ctx),
  license_expiry: ctx => renderExpiryDateCell('license_expiry', 'license_expiry', ctx),
  bank_account_number: renderBankAccountCell,
  qiwa_contract_value: renderQiwaContractCell,
  actions: renderActionsCell,
};

/** Dispatch each employee column while retaining the unknown-column fallback. */
export function renderEmployeeCell(ctx: CellContext): React.ReactNode {
  const renderer = Object.prototype.hasOwnProperty.call(EMPLOYEE_CELL_RENDERERS, ctx.col.key)
    ? EMPLOYEE_CELL_RENDERERS[ctx.col.key]
    : undefined;
  return renderer ? renderer(ctx) : <td key={ctx.col.key} className="ta-td !px-1">{EMPTY_DATA_PLACEHOLDER}</td>;
}
