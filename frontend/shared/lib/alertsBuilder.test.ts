import { describe, expect, it } from 'vitest';
import { buildAlertsFromResponses, type LeaveReturnAlertRow, type PersistedAlertRow } from './alertsBuilder';
import { LEFT_COMPANY_SPONSORSHIP_STATUSES } from './employeeVisibility';

describe('buildAlertsFromResponses', () => {
  it('includes commercial record name and renewal cost in employee expiry alerts when present', () => {
    const alerts = buildAlertsFromResponses(
      {
        employeesRes: {
          data: [
            {
              id: 'emp-1',
              name: 'أحمد',
              commercial_record: 'سجل مكة',
              residency_expiry: '2026-04-10',
              probation_end_date: null,
              health_insurance_expiry: null,
              license_expiry: null,
            },
          ],
        },
        vehiclesRes: { data: [] },
        platformAccountsRes: { data: [] },
        dbAlertsRes: { data: [] },
        sparePartsRes: { data: [] },
        abscondedRes: { data: [] },
        commercialRecordsRes: {
          data: [{
            name: 'سجل مكة',
            residency_renewal_monthly_cost: 650,
            residency_renewal_cost_period: 'yearly',
          }],
        },
        rentalVehiclesRes: { data: [] },
      },
      '2026-04-30',
      new Date('2026-04-07T00:00:00Z'),
    );

    expect(alerts[0]).toMatchObject({
      id: 'res-emp-1',
      type: 'residency',
      entityName: 'أحمد',
      commercialRecordName: 'سجل مكة',
      renewalDurationUnit: 'year',
      renewalDurationCount: 1,
      residencyRenewalCost: 650,
      residencyRenewalCostPeriod: 'yearly',
    });
  });

  it('merges persisted workflow state into its generated alert without duplicating it', () => {
    const alerts = buildAlertsFromResponses(
      {
        employeesRes: {
          data: [{
            id: 'emp-1',
            name: 'أحمد',
            commercial_record: 'سجل مكة',
            residency_expiry: '2026-04-10',
            probation_end_date: null,
            health_insurance_expiry: null,
            license_expiry: null,
          }],
        },
        vehiclesRes: { data: [] },
        platformAccountsRes: { data: [] },
        dbAlertsRes: {
          data: [{
            id: 'db-alert-1',
            source_key: 'res-emp-1',
            type: 'residency',
            due_date: '2026-04-10',
            is_resolved: false,
            message: 'إقامة أحمد',
            details: null,
            status: 'in_progress',
            assigned_to: 'user-1',
            assigned_profile: { name: 'مسؤول الموارد', email: null },
            estimated_cost: 725,
            resolution_note: 'جارٍ تجهيز الطلب',
          }],
        },
        sparePartsRes: { data: [] },
        abscondedRes: { data: [] },
        commercialRecordsRes: { data: [] },
        rentalVehiclesRes: { data: [] },
      },
      '2026-04-30',
      new Date('2026-04-07T00:00:00Z'),
    );

    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      id: 'res-emp-1',
      persistedId: 'db-alert-1',
      workflowStatus: 'in_progress',
      assignedTo: 'user-1',
      assignedName: 'مسؤول الموارد',
      estimatedCost: 725,
      resolutionNote: 'جارٍ تجهيز الطلب',
    });
  });

  it('creates a monthly rental reminder with the vehicle rental cost', () => {
    const alerts = buildAlertsFromResponses(
      {
        employeesRes: { data: [] },
        vehiclesRes: { data: [] },
        platformAccountsRes: { data: [] },
        dbAlertsRes: { data: [] },
        sparePartsRes: { data: [] },
        abscondedRes: { data: [] },
        commercialRecordsRes: { data: [] },
        rentalVehiclesRes: {
          data: [{
            id: 'vehicle-1',
            plate_number: 'ABC 1234',
            status: 'rental',
            rental_start_date: '2026-01-31',
            rental_monthly_amount: 1750,
          }],
        },
      },
      '2026-02-28',
      new Date(2026, 1, 24),
    );

    expect(alerts).toContainEqual(expect.objectContaining({
      id: 'rental-vehicle-1',
      type: 'vehicle_rental',
      dueDate: '2026-02-28',
      daysLeft: 4,
      estimatedCost: 1750,
    }));
  });

  it.each([
    {
      description: 'monthly renewal',
      employeeId: 'emp-expired',
      employeeName: 'موظف منتهي',
      recordName: 'سجل المقاولات',
      expiryDate: '2025-08-18',
      baseCost: 800,
      period: 'monthly' as const,
      expectedCost: 9600,
      expectedUnit: 'month' as const, expectedCount: 12,
    },
    {
      description: 'monthly renewal overdue by 300 days',
      employeeId: 'emp-expired-300-days',
      employeeName: 'موظف منتهي منذ 300 يوم',
      recordName: 'سجل 300 يوم',
      expiryDate: '2025-09-18',
      baseCost: 800,
      period: 'monthly' as const,
      expectedCost: 9600,
      expectedUnit: 'month' as const, expectedCount: 12,
    },
    {
      description: 'annual individual-establishment renewal',
      employeeId: 'emp-yearly',
      employeeName: 'موظف مؤسسة فردية',
      recordName: 'مؤسسة فردية',
      expiryDate: '2024-04-10',
      baseCost: 2400,
      period: 'yearly' as const,
      expectedCost: 7200,
      expectedUnit: 'year' as const, expectedCount: 3,
    },
  ])('charges enough $description periods to make the residency valid', ({
    employeeId,
    employeeName,
    recordName,
    expiryDate,
    baseCost,
    period,
    expectedCost,
    expectedUnit,
    expectedCount,
  }) => {
    const alerts = buildAlertsFromResponses(
      {
        employeesRes: {
          data: [{
            id: employeeId,
            name: employeeName,
            commercial_record: recordName,
            residency_expiry: expiryDate,
            probation_end_date: null,
            status: 'active',
          }],
        },
        vehiclesRes: { data: [] },
        platformAccountsRes: { data: [] },
        dbAlertsRes: { data: [] },
        sparePartsRes: { data: [] },
        abscondedRes: { data: [] },
        commercialRecordsRes: {
          data: [{
            name: recordName,
            residency_renewal_monthly_cost: baseCost,
            residency_renewal_cost_period: period,
          }],
        },
        rentalVehiclesRes: { data: [] },
      },
      '2026-12-31',
      new Date(2026, 6, 15),
    );

    expect(alerts[0]).toMatchObject({
      type: 'residency',
      residencyRenewalCost: expectedCost,
      residencyRenewalCostPeriod: period,
      renewalDurationUnit: expectedUnit,
      renewalDurationCount: expectedCount,
    });
  });

  it('uses calendar dates so the remaining days do not change with the current time', () => {
    const alerts = buildAlertsFromResponses(
      {
        employeesRes: {
          data: [{
            id: 'emp-calendar',
            name: 'موظف التقويم',
            residency_expiry: '2026-07-16',
            probation_end_date: null,
            status: 'active',
          }],
        },
        vehiclesRes: { data: [] },
        platformAccountsRes: { data: [] },
        dbAlertsRes: { data: [] },
        sparePartsRes: { data: [] },
        abscondedRes: { data: [] },
        commercialRecordsRes: { data: [] },
        rentalVehiclesRes: { data: [] },
      },
      '2026-07-31',
      new Date(2026, 6, 15, 23, 45),
    );

    expect(alerts[0]?.daysLeft).toBe(1);
  });

  it.each([
    { period: 'monthly' as const, cost: 800, expectedCost: 9_600, expectedUnit: 'month' as const, expectedCount: 12 },
    { period: 'yearly' as const, cost: 2_400, expectedCost: 4_800, expectedUnit: 'year' as const, expectedCount: 2 },
  ])('does not overcharge when a renewal lands exactly on today for $period billing', ({
    period,
    cost,
    expectedCost,
    expectedUnit,
    expectedCount,
  }) => {
    const expiryDate = period === 'monthly' ? '2025-07-15' : '2024-07-15';
    const alerts = buildAlertsFromResponses(
      {
        employeesRes: {
          data: [{
            id: `emp-${period}`,
            name: 'موظف حدود التجديد',
            commercial_record: 'السجل الحدودي',
            residency_expiry: expiryDate,
            probation_end_date: null,
            status: 'active',
          }],
        },
        vehiclesRes: { data: [] },
        platformAccountsRes: { data: [] },
        dbAlertsRes: { data: [] },
        sparePartsRes: { data: [] },
        abscondedRes: { data: [] },
        commercialRecordsRes: {
          data: [{
            name: 'السجل الحدودي',
            residency_renewal_monthly_cost: cost,
            residency_renewal_cost_period: period,
          }],
        },
        rentalVehiclesRes: { data: [] },
      },
      '2026-12-31',
      new Date(2026, 6, 15, 18, 30),
    );

    expect(alerts[0]).toMatchObject({
      residencyRenewalCost: expectedCost,
      renewalDurationUnit: expectedUnit,
      renewalDurationCount: expectedCount,
    });
  });

  it('preserves the real due date and generated cost when a workflow is snoozed', () => {
    const alerts = buildAlertsFromResponses(
      {
        employeesRes: { data: [] },
        vehiclesRes: { data: [] },
        platformAccountsRes: { data: [] },
        dbAlertsRes: {
          data: [{
            id: 'rental-workflow',
            source_key: 'rental-vehicle-1',
            type: 'vehicle_rental',
            due_date: '2026-07-20',
            snoozed_until: '2026-07-25',
            is_resolved: false,
            message: 'إيجار مركبة',
            details: null,
            status: 'snoozed',
            estimated_cost: null,
          }],
        },
        sparePartsRes: { data: [] },
        abscondedRes: { data: [] },
        commercialRecordsRes: { data: [] },
        rentalVehiclesRes: {
          data: [{
            id: 'vehicle-1',
            plate_number: 'ABC 1234',
            status: 'rental',
            rental_start_date: '2026-01-20',
            rental_monthly_amount: 1_750,
          }],
        },
      },
      '2026-07-31',
      new Date(2026, 6, 18),
    );

    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      dueDate: '2026-07-20',
      daysLeft: 2,
      snoozedUntil: '2026-07-25',
      estimatedCost: 1_750,
      workflowStatus: 'snoozed',
    });
  });

  it('reopens a workflow whose snooze date has already passed', () => {
    const alerts = buildAlertsFromResponses(
      {
        employeesRes: { data: [] },
        vehiclesRes: { data: [] },
        platformAccountsRes: { data: [] },
        dbAlertsRes: {
          data: [{
            id: 'rental-workflow',
            source_key: 'rental-vehicle-1',
            type: 'vehicle_rental',
            due_date: '2026-07-20',
            snoozed_until: '2026-07-10',
            is_resolved: false,
            message: 'إيجار مركبة',
            details: null,
            status: 'snoozed',
            estimated_cost: null,
          }],
        },
        sparePartsRes: { data: [] },
        abscondedRes: { data: [] },
        commercialRecordsRes: { data: [] },
        rentalVehiclesRes: {
          data: [{
            id: 'vehicle-1',
            plate_number: 'ABC 1234',
            status: 'rental',
            rental_start_date: '2026-01-20',
            rental_monthly_amount: 1_750,
          }],
        },
      },
      '2026-07-31',
      new Date(2026, 6, 18),
    );

    expect(alerts[0]).toMatchObject({ workflowStatus: 'open', snoozedUntil: null, resolved: false });
  });

  it('creates a fresh alert when a resolved document receives a new expiry date', () => {
    const alerts = buildAlertsFromResponses(
      {
        employeesRes: {
          data: [{
            id: 'emp-renewed',
            name: 'موظف جدد وثيقته',
            residency_expiry: '2027-07-15',
            probation_end_date: null,
            status: 'active',
          }],
        },
        vehiclesRes: { data: [] },
        platformAccountsRes: { data: [] },
        dbAlertsRes: {
          data: [{
            id: 'old-resolved-alert',
            source_key: 'res-emp-renewed',
            type: 'residency',
            due_date: '2026-07-15',
            is_resolved: true,
            message: 'الدورة السابقة',
            details: null,
            status: 'resolved',
          }],
        },
        sparePartsRes: { data: [] },
        abscondedRes: { data: [] },
        commercialRecordsRes: { data: [] },
        rentalVehiclesRes: { data: [] },
      },
      '2027-08-01',
      new Date(2027, 5, 15),
    );

    expect(alerts).toHaveLength(2);
    expect(alerts.find((alert) => alert.id === 'res-emp-renewed')).toMatchObject({
      dueDate: '2027-07-15',
      resolved: false,
    });
    expect(alerts.find((alert) => alert.id === 'old-resolved-alert')).toMatchObject({
      dueDate: '2026-07-15',
      resolved: true,
    });
  });

  it('does not create an absconded alert when the employee has no open vehicle custody', () => {
    const alerts = buildAlertsFromResponses(
      {
        employeesRes: { data: [] },
        vehiclesRes: { data: [] },
        platformAccountsRes: { data: [] },
        dbAlertsRes: { data: [] },
        sparePartsRes: { data: [] },
        abscondedRes: {
          data: [{
            id: 'emp-absconded-clean',
            name: 'هارب بلا عهدة',
            sponsorship_status: 'absconded',
            vehicle_assignments: [],
            employee_apps: [],
          }],
        },
        commercialRecordsRes: { data: [] },
        rentalVehiclesRes: { data: [] },
      },
      '2026-07-31',
      new Date(2026, 6, 15),
    );

    expect(alerts).toEqual([]);
  });

  it('does not expose an absconded alert even when the employee has an open vehicle custody', () => {
    const alerts = buildAlertsFromResponses(
      {
        employeesRes: { data: [] },
        vehiclesRes: { data: [] },
        platformAccountsRes: { data: [] },
        dbAlertsRes: { data: [] },
        sparePartsRes: { data: [] },
        abscondedRes: {
          data: [{
            id: 'emp-absconded-custody',
            name: 'هارب معه دباب',
            sponsorship_status: 'absconded',
            vehicle_assignments: [{ end_date: null, vehicles: { plate_number: 'ABC 123', type: 'motorcycle' } }],
            employee_apps: [],
          }],
        },
        commercialRecordsRes: { data: [] },
        rentalVehiclesRes: { data: [] },
      },
      '2026-07-31',
      new Date(2026, 6, 15),
    );

    expect(alerts).toEqual([]);
  });

  it('does not expose a persisted absconded alert', () => {
    const abscondedEmployee = {
      id: 'emp-1',
      name: 'هارب محسوم',
      sponsorship_status: 'absconded',
      vehicle_assignments: [{ end_date: null, vehicles: { plate_number: 'ABC 123', type: 'motorcycle' } }],
      employee_apps: [],
    };
    // The absconded alert's due date is generated from `today`, so a row saved on any earlier
    // day carries a different due_date — matching on the date alone would fail every day after.
    const persistedRow = {
      id: 'row-1',
      type: 'employee_absconded',
      due_date: '2026-07-10',
      is_resolved: true,
      message: 'هارب محسوم',
      details: null,
      entity_id: 'emp-1',
      entity_type: 'employee',
      source_key: 'absconded-emp-1',
      status: 'resolved' as const,
      assigned_to: null,
      estimated_cost: null,
      resolution_note: 'تم استرجاع الدباب',
      snoozed_until: null,
      assigned_profile: null,
    };

    const alerts = buildAlertsFromResponses(
      {
        employeesRes: { data: [] },
        vehiclesRes: { data: [] },
        platformAccountsRes: { data: [] },
        dbAlertsRes: { data: [persistedRow] },
        sparePartsRes: { data: [] },
        abscondedRes: { data: [abscondedEmployee] },
        commercialRecordsRes: { data: [] },
        rentalVehiclesRes: { data: [] },
      },
      '2026-07-31',
      new Date(2026, 6, 15),
    );

    expect(alerts).toEqual([]);
  });

  it('never emits two alerts under the same id', () => {
    const alerts = buildAlertsFromResponses(
      {
        employeesRes: {
          data: [{
            id: 'emp-1', name: 'أحمد', commercial_record: null,
            residency_expiry: '2026-07-20', probation_end_date: null,
            health_insurance_expiry: null, license_expiry: null,
            sponsorship_status: 'valid', status: 'active',
          }],
        },
        vehiclesRes: { data: [] },
        platformAccountsRes: { data: [] },
        dbAlertsRes: {
          data: [{
            id: 'row-1', type: 'residency', due_date: '2026-07-20', is_resolved: false,
            message: 'أحمد', details: null, entity_id: 'emp-1', entity_type: 'employee',
            source_key: 'res-emp-1', status: 'in_progress' as const, assigned_to: null,
            estimated_cost: 500, resolution_note: null, snoozed_until: null, assigned_profile: null,
          }],
        },
        sparePartsRes: { data: [] },
        abscondedRes: { data: [] },
        commercialRecordsRes: { data: [] },
        rentalVehiclesRes: { data: [] },
      },
      '2026-07-31',
      new Date(2026, 6, 15),
    );

    expect(new Set(alerts.map((alert) => alert.id)).size).toBe(alerts.length);
  });

  it.each([
    { status: 'inactive', sponsorshipStatus: 'sponsored' },
    { status: 'active', sponsorshipStatus: 'absconded' },
    { status: 'active', sponsorshipStatus: 'terminated' },
  ])('does not create expiry alerts for excluded employees', ({ status, sponsorshipStatus }) => {
    const alerts = buildAlertsFromResponses(
      {
        employeesRes: {
          data: [{
            id: `${status}-${sponsorshipStatus}`,
            name: 'موظف مستبعد',
            residency_expiry: '2026-07-01',
            probation_end_date: null,
            status,
            sponsorship_status: sponsorshipStatus,
          }],
        },
        vehiclesRes: { data: [] },
        platformAccountsRes: { data: [] },
        dbAlertsRes: { data: [] },
        sparePartsRes: { data: [] },
        abscondedRes: { data: [] },
        commercialRecordsRes: { data: [] },
        rentalVehiclesRes: { data: [] },
      },
      '2026-07-31',
      new Date(2026, 6, 15),
    );

    expect(alerts).toEqual([]);
  });

  describe('employees who left the company', () => {
    const alertsFor = (sponsorshipStatus: string) =>
      buildAlertsFromResponses(
        {
          employeesRes: {
            data: [{
              id: `emp-${sponsorshipStatus}`,
              name: 'موظف',
              residency_expiry: '2026-07-01',
              probation_end_date: null,
              status: 'active',
              sponsorship_status: sponsorshipStatus,
            }],
          },
          vehiclesRes: { data: [] },
          platformAccountsRes: { data: [] },
          dbAlertsRes: { data: [] },
          sparePartsRes: { data: [] },
          abscondedRes: { data: [] },
          commercialRecordsRes: { data: [] },
          rentalVehiclesRes: { data: [] },
        },
        '2026-07-31',
        new Date(2026, 6, 15),
      );

    it('defines the six statuses that mean the employee has left (decision D11)', () => {
      expect([...LEFT_COMPANY_SPONSORSHIP_STATUSES].sort()).toEqual(
        ['absconded', 'canceled', 'expired', 'final_exit', 'inactive', 'terminated'],
      );
    });

    it.each(['absconded', 'expired', 'terminated', 'inactive', 'canceled', 'final_exit', 'FINAL_EXIT'])(
      'raises no expiry alerts for sponsorship status %s',
      (status) => {
        expect(alertsFor(status)).toEqual([]);
      },
    );

    it.each(['sponsored', 'valid'])('still raises the residency alert for sponsorship status %s', (status) => {
      expect(alertsFor(status).map((alert) => alert.type)).toContain('residency');
    });
  });
});

describe('leave return alerts', () => {
  const TODAY = new Date(2026, 11, 8);
  const emptySources = {
    employeesRes: { data: [] },
    vehiclesRes: { data: [] },
    platformAccountsRes: { data: [] },
    dbAlertsRes: { data: [] },
    sparePartsRes: { data: [] },
    abscondedRes: { data: [] },
    commercialRecordsRes: { data: [] },
    rentalVehiclesRes: { data: [] },
  };
  const row = (overrides: Partial<LeaveReturnAlertRow> = {}): LeaveReturnAlertRow => ({
    id: 'lr-1',
    employee_id: 'emp-9',
    employee_name: 'سعيد',
    start_date: '2026-11-20',
    end_date: '2026-12-03',
    is_travel: false,
    exit_reentry_visa_expiry: null,
    ...overrides,
  });
  const build = (rows: LeaveReturnAlertRow[], dbAlerts: PersistedAlertRow[] = []) =>
    buildAlertsFromResponses(
      { ...emptySources, dbAlertsRes: { data: dbAlerts }, leaveReturnsRes: { data: rows } },
      '2027-03-01',
      TODAY,
    );

  it('flags a rider 4 days late as an urgent overdue return', () => {
    expect(build([row()])).toEqual([
      expect.objectContaining({
        id: 'leave-late-lr-1',
        sourceKey: 'leave-late-lr-1',
        type: 'leave_return_overdue',
        severity: 'urgent',
        daysLeft: -4,
        dueDate: '2026-12-04',
        entityType: 'employee',
        entityId: 'emp-9',
        entityName: 'سعيد',
      }),
    ]);
  });

  it('warns about a return 2 days away and informs about one 4 days away', () => {
    const alerts = build([
      row({ id: 'lr-2', end_date: '2026-12-09' }),
      row({ id: 'lr-4', employee_id: 'emp-4', end_date: '2026-12-11' }),
    ]);
    expect(alerts.find((a) => a.id === 'leave-due-lr-2')).toMatchObject({
      type: 'leave_return_due', severity: 'warning', daysLeft: 2, dueDate: '2026-12-10',
    });
    expect(alerts.find((a) => a.id === 'leave-due-lr-4')).toMatchObject({
      type: 'leave_return_due', severity: 'info', daysLeft: 4,
    });
  });

  it('treats a rider due back today as a due return, not overdue', () => {
    expect(build([row({ end_date: '2026-12-07' })])).toEqual([
      expect.objectContaining({ id: 'leave-due-lr-1', type: 'leave_return_due', severity: 'warning', daysLeft: 0 }),
    ]);
  });

  it('raises exit/re-entry visa alerts for riders abroad', () => {
    const alerts = build([
      row({ id: 'lr-v5', end_date: '2027-01-10', is_travel: true, exit_reentry_visa_expiry: '2026-12-13' }),
      row({ id: 'lr-v12', employee_id: 'emp-12', end_date: '2027-01-10', is_travel: true, exit_reentry_visa_expiry: '2026-12-20' }),
    ]);
    expect(alerts.find((a) => a.id === 'leave-visa-lr-v5')).toMatchObject({
      type: 'exit_reentry_visa', severity: 'urgent', daysLeft: 5, dueDate: '2026-12-13',
    });
    expect(alerts.find((a) => a.id === 'leave-visa-lr-v12')).toMatchObject({
      type: 'exit_reentry_visa', severity: 'warning', daysLeft: 12,
    });
    expect(alerts.some((a) => a.type === 'leave_return_due' || a.type === 'leave_return_overdue')).toBe(false);
  });

  it('merges a persisted workflow row into the generated overdue alert', () => {
    const alerts = build([row()], [{
      id: 'db-leave-1',
      source_key: 'leave-late-lr-1',
      type: 'leave_return_overdue',
      due_date: '2026-12-04',
      is_resolved: false,
      message: 'سعيد',
      details: null,
      status: 'in_progress',
    }]);
    expect(alerts.filter((a) => a.id === 'leave-late-lr-1')).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ persistedId: 'db-leave-1', workflowStatus: 'in_progress' });
  });

  it('builds nothing when the slice is missing', () => {
    expect(buildAlertsFromResponses(emptySources, '2027-03-01', TODAY)).toEqual([]);
  });
});
