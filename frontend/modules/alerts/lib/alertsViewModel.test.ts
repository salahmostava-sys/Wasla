import { describe, expect, it } from 'vitest';
import type { Alert } from '@shared/lib/alertsBuilder';
import {
  calculateAlertStats,
  calculateResidencyRenewalCost,
  compareAlerts,
  filterAlerts,
  getCommercialRecords,
  getResidencyCostCardViewModel,
  getStatsFilters,
  hasActiveAlertFilters,
  isAlertAttentionFilter,
  isAlertSeverityFilter,
  isAlertTypeFilter,
  isAlertWorkflowFilter,
  type AlertFilters,
} from '@modules/alerts/lib/alertsViewModel';

const defaultFilters: AlertFilters = {
  type: 'all',
  severity: 'all',
  workflow: 'all',
  attention: 'all',
  commercialRecord: 'all',
  search: '',
  dueDateFrom: '',
  dueDateTo: '',
};

const createAlert = (overrides: Partial<Alert> = {}): Alert => ({
  id: 'alert-1',
  type: 'residency',
  entityName: 'أحمد محمد',
  dueDate: '2026-07-10',
  daysLeft: -5,
  severity: 'urgent',
  resolved: false,
  assignedTo: null,
  commercialRecordName: 'السجل الرئيسي',
  residencyRenewalCost: 2_400,
  ...overrides,
});

describe('alerts view model', () => {
  it('combines type, workflow, commercial record, and search filters', () => {
    const matchingAlert = createAlert({ workflowStatus: 'in_progress' });
    const otherRecord = createAlert({ id: 'alert-2', commercialRecordName: 'السجل الزراعي' });
    const filters: AlertFilters = {
      ...defaultFilters,
      type: 'expired_residency_cost',
      workflow: 'in_progress',
      commercialRecord: 'السجل الرئيسي',
      search: 'أحمد',
    };

    expect(filterAlerts([otherRecord, matchingAlert], filters)).toEqual([matchingAlert]);
  });

  it('sorts urgent alerts first, then by due date distance', () => {
    const warning = createAlert({ id: 'warning', severity: 'warning', daysLeft: -20 });
    const urgentLater = createAlert({ id: 'urgent-later', daysLeft: 3 });
    const urgentOverdue = createAlert({ id: 'urgent-overdue', daysLeft: -2 });

    expect([warning, urgentLater, urgentOverdue].sort(compareAlerts).map((alert) => alert.id))
      .toEqual(['urgent-overdue', 'urgent-later', 'warning']);
  });

  it('calculates expired residency cost and excludes future missing costs from the expired card', () => {
    const alerts = [
      createAlert({ id: 'priced-expired', residencyRenewalCost: 7_200 }),
      createAlert({ id: 'missing-expired', residencyRenewalCost: null }),
      createAlert({ id: 'missing-future', daysLeft: 10, residencyRenewalCost: null, severity: 'info' }),
      createAlert({ id: 'vehicle', type: 'insurance', daysLeft: 4, residencyRenewalCost: null }),
    ];

    expect(calculateAlertStats(alerts)).toEqual({
      activeCount: 4,
      overdueCount: 2,
      dueWithinWeekCount: 1,
      unassignedCount: 4,
      expiredResidencyCost: 7_200,
      expiredResidencyMissingCostCount: 1,
    });
  });

  it('returns unique sorted commercial records', () => {
    const alerts = [
      createAlert({ commercialRecordName: 'السجل الزراعي' }),
      createAlert({ id: 'alert-2', commercialRecordName: 'السجل الرئيسي' }),
      createAlert({ id: 'alert-3', commercialRecordName: 'السجل الزراعي' }),
    ];

    expect(getCommercialRecords(alerts)).toEqual(['السجل الرئيسي', 'السجل الزراعي']);
  });

  it('validates persisted filter values and detects active filters', () => {
    expect(isAlertTypeFilter('vehicle_rental')).toBe(true);
    expect(isAlertSeverityFilter('critical')).toBe(false);
    expect(isAlertWorkflowFilter('resolved')).toBe(false);
    expect(isAlertAttentionFilter('due_7_days')).toBe(true);
    expect(hasActiveAlertFilters(defaultFilters)).toBe(false);
    expect(hasActiveAlertFilters({ ...defaultFilters, search: 'أحمد' })).toBe(true);
    expect(hasActiveAlertFilters({ ...defaultFilters, dueDateFrom: '2026-08-01', dueDateTo: '2026-09-15' })).toBe(true);
  });

  it('filters alerts by a calendar due-date range spanning multiple months', () => {
    const withinRange = createAlert({ id: 'within', type: 'residency', dueDate: '2026-08-20' });
    const beforeRange = createAlert({ id: 'before', type: 'residency', dueDate: '2026-07-15' });
    const afterRange = createAlert({ id: 'after', type: 'residency', dueDate: '2026-09-20' });
    const onBoundary = createAlert({ id: 'boundary', type: 'residency', dueDate: '2026-09-15' });

    const filtered = filterAlerts(
      [withinRange, beforeRange, afterRange, onBoundary],
      { ...defaultFilters, dueDateFrom: '2026-08-01', dueDateTo: '2026-09-15' },
    );

    expect(filtered.map((alert) => alert.id)).toEqual(['within', 'boundary']);
  });

  it('treats an open-ended range as bounded only on the given side', () => {
    const early = createAlert({ id: 'early', dueDate: '2026-07-01' });
    const late = createAlert({ id: 'late', dueDate: '2026-12-01' });

    expect(filterAlerts([early, late], { ...defaultFilters, dueDateFrom: '2026-08-01', dueDateTo: '' }))
      .toEqual([late]);
    expect(filterAlerts([early, late], { ...defaultFilters, dueDateFrom: '', dueDateTo: '2026-08-01' }))
      .toEqual([early]);
  });

  it('scopes summary-card stats to the due-date range without being zeroed by the cards\' own type/attention toggles', () => {
    const withinRange = createAlert({
      id: 'within', type: 'residency', dueDate: '2026-08-20', daysLeft: -3, residencyRenewalCost: 2_400,
    });
    const outsideRange = createAlert({
      id: 'outside', type: 'residency', dueDate: '2026-11-01', daysLeft: -1, residencyRenewalCost: 9_999,
    });

    const filters: AlertFilters = {
      ...defaultFilters,
      dueDateFrom: '2026-08-01',
      dueDateTo: '2026-09-15',
      type: 'expired_residency_cost',
      attention: 'overdue',
    };

    const statsFilters = getStatsFilters(filters);
    expect(statsFilters.type).toBe('all');
    expect(statsFilters.attention).toBe('all');
    expect(statsFilters.dueDateFrom).toBe('2026-08-01');
    expect(statsFilters.dueDateTo).toBe('2026-09-15');

    const statsSource = filterAlerts([withinRange, outsideRange], statsFilters);
    expect(calculateAlertStats(statsSource).expiredResidencyCost).toBe(2_400);

    // The list itself still applies the full filters, including the cards' own toggles.
    expect(filterAlerts([withinRange, outsideRange], filters).map((alert) => alert.id)).toEqual(['within']);
  });

  it('includes not-yet-due residencies in the renewal cost total, unlike the strictly-overdue expired stat', () => {
    const alreadyOverdue = createAlert({ id: 'overdue', type: 'residency', daysLeft: -5, residencyRenewalCost: 1_000 });
    const dueNextMonth = createAlert({ id: 'upcoming', type: 'residency', daysLeft: 20, residencyRenewalCost: 3_000 });
    const alerts = [alreadyOverdue, dueNextMonth];

    // The default "expired" stat still excludes what hasn't come due yet.
    expect(calculateAlertStats(alerts).expiredResidencyCost).toBe(1_000);
    // The renewal-cost total (used once a due-date range is active) counts both.
    expect(calculateResidencyRenewalCost(alerts)).toEqual({ cost: 4_000, missingCostCount: 0 });
  });

  it('switches the residency cost card between the expired-only and in-range totals based on whether a date range is set', () => {
    const expiredStats = { expiredResidencyCost: 1_000, expiredResidencyMissingCostCount: 1 };
    const inRangeCost = { cost: 4_000, missingCostCount: 0 };

    expect(getResidencyCostCardViewModel(false, expiredStats, inRangeCost)).toEqual({
      title: 'تكلفة الإقامات المنتهية',
      cost: 1_000,
      missingCostCount: 1,
    });
    expect(getResidencyCostCardViewModel(true, expiredStats, inRangeCost)).toEqual({
      title: 'تكلفة تجديد الإقامات خلال الفترة',
      cost: 4_000,
      missingCostCount: 0,
    });
  });
});
