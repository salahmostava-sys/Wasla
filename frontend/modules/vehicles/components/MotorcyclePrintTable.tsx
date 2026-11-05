import type { VehicleInventoryRow } from '@services/vehicleReportService';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Fuel } from 'lucide-react';
import { useMotorcycleFileActions } from '@modules/vehicles/hooks/useMotorcycleFileActions';
import { vehicleStatusLabel, displayCell } from '@modules/vehicles/lib/motorcycleDisplay';

export function MotorcyclePrintRow({ v, idx }: Readonly<{ v: VehicleInventoryRow; idx: number }>) {
  const { t: tr } = useTranslation();
  return (
    <tr className="border-b border-border/30">
      <td>{idx + 1}</td>
      <td>{v.plate_number}</td>
      <td>{displayCell(v.plate_number_en)}</td>
      <td>{tr(v.type === 'motorcycle' ? 'pageUiMotorcycle' : 'pageUiCar')}</td>
      <td>{displayCell(v.brand)}</td>
      <td>{displayCell(v.model)}</td>
      <td>{v.year ?? '—'}</td>
      <td>{displayCell(v.serial_number)}</td>
      <td>{displayCell(v.chassis_number)}</td>
      <td>{displayCell(v.notes)}</td>
      <td>{displayCell(v.current_rider)}</td>
      <td>{tr(vehicleStatusLabel(v.status))}</td>
      <td>{v.has_fuel_chip ? tr('pageUiYes') : tr('pageUiNo')}</td>
      <td>{displayCell(v.insurance_expiry)}</td>
      <td>{displayCell(v.registration_expiry)}</td>
      <td>{displayCell(v.authorization_expiry)}</td>
      <td>—</td>
    </tr>
  );
}

export const MotorcyclePrintTable = memo(function MotorcyclePrintTable({
  filtered,
  tableRef,
}: Readonly<{
  filtered: VehicleInventoryRow[];
  tableRef: ReturnType<typeof useMotorcycleFileActions>['tableRef'];
}>) {
  return (
    <div className="hidden">
      <table ref={tableRef} className="w-full min-w-[2200px] table-fixed">
        <colgroup>
          <col style={{ width: 40 }} />
          <col style={{ width: 108 }} />
          <col style={{ width: 108 }} />
          <col style={{ width: 92 }} />
          <col style={{ width: 100 }} />
          <col style={{ width: 100 }} />
          <col style={{ width: 72 }} />
          <col style={{ width: 132 }} />
          <col style={{ width: 140 }} />
          <col style={{ width: 300 }} />
          <col style={{ width: 240 }} />
          <col style={{ width: 168 }} />
          <col style={{ width: 104 }} />
          <col style={{ width: 118 }} />
          <col style={{ width: 118 }} />
          <col style={{ width: 118 }} />
          <col style={{ width: 88 }} />
        </colgroup>
        <MotorcyclePrintHeader />
        <tbody>
          {filtered.map((v, idx) => (
            <MotorcyclePrintRow key={v.id} v={v} idx={idx} />
          ))}
        </tbody>
      </table>
    </div>
  );
});

export function MotorcyclePrintHeader() {
  const { t: tr } = useTranslation();
  return (
    <thead className="ta-thead">
      <tr>
        <th className="ta-th">#</th>
        <th className="ta-th">{tr('pageUiPlateArabic')}</th>
        <th className="ta-th">{tr('pageUiPlateEnglish')}</th>
        <th className="ta-th">{tr('pageUiType')}</th>
        <th className="ta-th">{tr('pageUiBrand')}</th>
        <th className="ta-th">{tr('pageUiModel')}</th>
        <th className="ta-th">{tr('pageUiYear')}</th>
        <th className="ta-th">{tr('pageUiSerialNumber')}</th>
        <th className="ta-th">{tr('pageUiChassisNumber')}</th>
        <th className="ta-th min-w-[18rem]">{tr('pageUiNotes')}</th>
        <th className="ta-th min-w-[14rem]">{tr('pageUiCurrentRider')}</th>
        <th className="ta-th">{tr('pageUiStatus')}</th>
        <th className="ta-th">
          <span className="inline-flex items-center gap-1">
            <Fuel size={12} aria-hidden /> {tr('pageUiFuelChip')}
          </span>
        </th>
        <th className="ta-th">{tr('pageUiInsuranceExpiry')}</th>
        <th className="ta-th">{tr('pageUiRegistrationExpiry')}</th>
        <th className="ta-th">{tr('pageUiAuthorizationExpiry')}</th>
        <th className="ta-th">{tr('pageUiActionsPlural')}</th>
      </tr>
    </thead>
  );
}
