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
import { getContrastTextColor } from "./EmployeeTableFilters";
import type { TFunction } from "i18next";
import type { EmployeeAppOption, InlineEmployeeFieldUpdate } from "@services/employeeService";
import type { EmployeeTableContextValue } from '@modules/employees/context/EmployeeTableContext';

export type CellContext = {
  col: ColumnDef;
  colIdx: number;
  emp: Employee;
  globalIdx: number;
  presenceUser?: { userId: string; name: string; color: string };
  res: { days: number | null };
  daysColor: string;
  permissions: { can_edit: boolean; can_delete: boolean };
  canEditPlatforms: boolean;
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
        <span className="absolute -top-2.5 start-1 z-30 rounded px-1.5 py-0 text-[8px] font-medium text-white whitespace-nowrap shadow-sm" style={{ backgroundColor: presenceUser.color }}>
          {presenceUser.name}
        </span>
      )}
    </td>
  );
}

function renderNameCell(ctx: CellContext): React.ReactNode {
  const { emp, setSelectedEmployee } = ctx;
  return (
    <td key="name" className="ta-td !px-1 align-middle">
      <Button variant="ghost" type="button"
        onClick={() => setSelectedEmployee(emp.id)}
        className="flex items-center justify-start gap-2 text-xs sm:text-sm font-semibold text-foreground transition-colors hover:text-primary text-start px-2 w-full"
      >
        <EmployeeAvatar path={emp.personal_photo_url} name={emp.name} />
        <span className="whitespace-nowrap truncate max-w-[135px]">{emp.name}</span>
      </Button>
    </td>
  );
}

function renderPlatformAppsCell(ctx: CellContext): React.ReactNode {
  const { emp, emptyCell, permissions, canEditPlatforms, availableApps, saveField, t } = ctx;
  const renderDisplay = () => (
      <div className="flex min-h-[22px] items-center justify-center gap-1 flex-wrap">
        {emp.platform_apps?.length
          ? emp.platform_apps.map((app) => (
              <span key={app.id} className="inline-flex items-center px-1.5 py-[1px] rounded text-[9px] font-medium leading-tight"
                style={{ backgroundColor: app.brand_color || "#1f54ad", color: getContrastTextColor(app.brand_color || "#1f54ad") }}
              >
                {app.name}
              </span>
            ))
          : emptyCell}
      </div>
  );
  // Keep existing assignments selectable even when a platform is inactive.
  const apps = [...availableApps, ...(emp.platform_apps ?? []).filter(app => !availableApps.some(option => option.id === app.id))];
  return (
    <td key="platform_apps" className="ta-td !px-1">
      {permissions.can_edit && canEditPlatforms ? (
        <InlineMultiSelectEditor
          label={t('platform')}
          values={(emp.platform_apps ?? []).map(app => app.id)}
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
                  <span className={`text-[10px] ${color}`}>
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
    <td key="actions" className="ta-td !px-1 text-center">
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

function renderEmployeeProfessionalCell(ctx: CellContext): React.ReactNode {
  switch (ctx.col.key) {
    case "job_title": return renderJobTitleCell(ctx);
    case "city": return renderCityCell(ctx);
    case "nationality": return renderNationalityCell(ctx);
    case "platform_apps": return renderPlatformAppsCell(ctx);
    case "commercial_record": return renderCommercialRecordCell(ctx);
    default: return null;
  }
}

function renderEmployeeStatusCell(ctx: CellContext): React.ReactNode {
  const { col, emp } = ctx;
  switch (col.key) {
    case "residency_combined": return renderResidencyCell(ctx);
    case "sponsorship_status": return renderSponsorshipCell(ctx);
    case "status": return (
      <td key="status" className="ta-td !px-1">
        <div className="flex min-h-[22px] items-center justify-center"><StatusBadge status={emp.status} /></div>
      </td>
    );
    case "license_status": return (
      <td key="license_status" className="ta-td !px-1">
        <div className="flex min-h-[22px] items-center justify-center"><LicenseBadge status={emp.license_status} /></div>
      </td>
    );
    default: return null;
  }
}

function renderEmployeeDatesCell(ctx: CellContext): React.ReactNode {
  const { col, emp, formatDateCell, emptyCell, renderTextValue } = ctx;
  switch (col.key) {
    case "join_date": return <td key="join_date" className="ta-td !px-1"><div className="flex min-h-[22px] items-center justify-center">{emp.join_date ? renderTextValue(formatDateCell(emp.join_date), { dir: "ltr" }) : emptyCell}</div></td>;
    case "birth_date": return <td key="birth_date" className="ta-td !px-1"><div className="flex min-h-[22px] items-center justify-center">{emp.birth_date ? renderTextValue(formatDateCell(emp.birth_date), { dir: "ltr" }) : emptyCell}</div></td>;
    case "probation_end_date": return renderProbationCell(ctx);
    case "health_insurance_expiry": return renderExpiryDateCell("health_insurance_expiry", "health_insurance_expiry", ctx);
    case "license_expiry": return renderExpiryDateCell("license_expiry", "license_expiry", ctx);
    default: return null;
  }
}

export function renderEmployeeCell(ctx: CellContext): React.ReactNode {
  const { col, emp, renderTextValue, renderEditableTextCell, emptyCell, t } = ctx;
  switch (col.key) {
    case "seq": return renderSeqCell(ctx);
    case "name": return renderNameCell(ctx);
    case "name_en": return <td key="name_en" className="ta-td employee-ltr-cell !px-1 !text-left" dir="ltr">{renderEditableTextCell(emp.id, "name_en", emp.name_en, { dir: "ltr", className: "employee-ltr-value !text-left", placeholder: t('englishNamePlaceholder') })}</td>;
    case "national_id": return <td key="national_id" className="ta-td employee-ltr-cell !px-1" dir="ltr">{renderTextValue(emp.national_id, { dir: "ltr", className: "employee-ltr-value tabular-nums" })}</td>;
    case "phone": return <td key="phone" className="ta-td employee-ltr-cell !px-1" dir="ltr"><div className="flex min-h-[22px] items-center justify-center">{renderTextValue(emp.phone, { dir: "ltr", className: "employee-ltr-value" })}</div></td>;
    case "email": return (
      <td key="email" className="ta-td employee-ltr-cell !px-1" dir="ltr">
        {emp.email ? <a href={`mailto:${normalizeEmployeeEmail(emp.email)}`} className="employee-ltr-value text-primary hover:underline text-sm">{normalizeEmployeeEmail(emp.email)}</a> : emptyCell}
      </td>
    );
    case "job_title":
    case "city":
    case "nationality":
    case "platform_apps":
    case "commercial_record":
      return renderEmployeeProfessionalCell(ctx);
    case "residency_combined":
    case "sponsorship_status":
    case "status":
    case "license_status":
      return renderEmployeeStatusCell(ctx);
    case "join_date":
    case "birth_date":
    case "probation_end_date":
    case "health_insurance_expiry":
    case "license_expiry":
      return renderEmployeeDatesCell(ctx);
    case "bank_account_number": {
      const accountNumber = normalizeEmployeeBankAccount(emp.bank_account_number ?? '');
      const bankName = getSaudiBankName(accountNumber);
      const bankColor = getSaudiBankColor(accountNumber);
      return (
        <td key="bank_account_number" className="ta-td employee-ltr-cell !px-1" dir="ltr">
          <div className="flex flex-col items-center justify-center text-center">
            {renderTextValue(accountNumber, { dir: "ltr", className: "employee-ltr-value tabular-nums" })}
            {bankName && (
              <span className={`text-[11px] font-medium mt-0.5 ${bankColor}`}>
                {bankName}
              </span>
            )}
          </div>
        </td>
      );
    }
    case "qiwa_contract_value": {
      const value = emp.qiwa_contract_value;
      return (
        <td key="qiwa_contract_value" className="ta-td employee-ltr-cell !px-1" dir="ltr">
          <div className="flex min-h-[22px] items-center justify-center">
            {value === null || value === undefined
              ? emptyCell
              : renderTextValue(formatCurrency(value), {
                  dir: 'ltr',
                  className: 'employee-ltr-value tabular-nums',
                })}
          </div>
        </td>
      );
    }
    case "actions": return renderActionsCell(ctx);
    default: return <td key={(col as { key: string }).key} className="ta-td !px-1">{EMPTY_DATA_PLACEHOLDER}</td>;
  }
}
