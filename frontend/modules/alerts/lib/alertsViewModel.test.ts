import { afterEach, describe, expect, it } from 'vitest';
import i18n from '@app/i18n';
import type { Alert } from '@shared/lib/alertsBuilder';
import {
  ALERT_TYPE_FILTERS,
  calculateAlertStats,
  calculateResidencyRenewalCost,
  compareAlerts,
  countHiddenSnoozedAlerts,
  filterAlerts,
  formatAlertCost,
  getAlertDueLabel,
  getAlertTypeFilterLabel,
  getAlertTypeLabel,
  getCommercialRecords,
  getRenewalDurationLabel,
  getSeverityLabel,
  getWorkflowLabel,
  getResidencyCostCardViewModel,
  getResidencyCostCardForAlerts,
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
  afterEach(async () => {
    await i18n.changeLanguage('ar');
  });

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
      titleKey: 'alertsResidencyCostExpiredTitle',
      cost: 1_000,
      missingCostCount: 1,
      filterType: 'expired_residency_cost',
    });
    expect(getResidencyCostCardViewModel(true, expiredStats, inRangeCost)).toEqual({
      titleKey: 'alertsResidencyCostInRangeTitle',
      cost: 4_000,
      missingCostCount: 0,
      filterType: 'residency',
    });
  });

  it('calculates the residency cost card from only the alerts left visible by the filters', () => {
    const visible = createAlert({ id: 'visible', type: 'residency', daysLeft: -4, residencyRenewalCost: 2_400 });
    const filteredOut = createAlert({ id: 'filtered-out', type: 'residency', daysLeft: -2, residencyRenewalCost: 9_600 });

    expect(getResidencyCostCardForAlerts([visible], false)).toMatchObject({
      cost: 2_400,
      missingCostCount: 0,
    });
    expect(getResidencyCostCardForAlerts([visible, filteredOut], false).cost).toBe(12_000);
  });

  it('makes the residency cost card apply a filter that matches the total it displays', () => {
    const overdue = createAlert({ id: 'overdue', type: 'residency', dueDate: '2026-08-20', daysLeft: -3, residencyRenewalCost: 1_000 });
    const upcoming = createAlert({ id: 'upcoming', type: 'residency', dueDate: '2026-09-01', daysLeft: 20, severity: 'info', residencyRenewalCost: 3_000 });
    const alerts = [overdue, upcoming];
    const rangeFilters: AlertFilters = { ...defaultFilters, dueDateFrom: '2026-08-01', dueDateTo: '2026-09-15' };

    // With a range active the card totals both (4,000) — so its filter must not be the overdue-only one.
    const card = getResidencyCostCardViewModel(
      true,
      { expiredResidencyCost: 1_000, expiredResidencyMissingCostCount: 0 },
      calculateResidencyRenewalCost(alerts),
    );
    expect(card.cost).toBe(4_000);
    expect(filterAlerts(alerts, { ...rangeFilters, type: card.filterType }).map((alert) => alert.id))
      .toEqual(['overdue', 'upcoming']);

    // Without a range it totals the overdue only, and its filter narrows to exactly those.
    const expiredCard = getResidencyCostCardViewModel(
      false,
      { expiredResidencyCost: 1_000, expiredResidencyMissingCostCount: 0 },
      calculateResidencyRenewalCost(alerts),
    );
    expect(expiredCard.cost).toBe(1_000);
    expect(filterAlerts(alerts, { ...defaultFilters, type: expiredCard.filterType }).map((alert) => alert.id))
      .toEqual(['overdue']);
  });

  it('hides a snoozed alert until its snooze date passes, and surfaces it under the snoozed filter', () => {
    const today = '2026-08-10';
    const snoozed = createAlert({ id: 'snoozed', workflowStatus: 'snoozed', snoozedUntil: '2026-08-25' });
    const snoozeElapsed = createAlert({ id: 'elapsed', workflowStatus: 'snoozed', snoozedUntil: '2026-08-09' });
    const open = createAlert({ id: 'open' });
    const alerts = [snoozed, snoozeElapsed, open];

    expect(filterAlerts(alerts, defaultFilters, today).map((alert) => alert.id)).toEqual(['elapsed', 'open']);
    expect(countHiddenSnoozedAlerts(alerts, defaultFilters, today)).toBe(1);

    // Explicitly asking for snoozed alerts still shows the not-yet-due one.
    expect(filterAlerts(alerts, { ...defaultFilters, workflow: 'snoozed' }, today).map((alert) => alert.id))
      .toEqual(['snoozed', 'elapsed']);
    expect(countHiddenSnoozedAlerts(alerts, { ...defaultFilters, workflow: 'snoozed' }, today)).toBe(0);
  });

  it('formats alert cost through the shared currency formatter', () => {
    expect(formatAlertCost(2_400)).toBe('2,400.00 ر.س');
  });

  it('resolves labels through i18n rather than hardcoded strings', () => {
    expect(getAlertTypeLabel('residency')).toBe('إقامة');
    expect(getSeverityLabel('urgent')).toBe('عاجل');
    expect(getWorkflowLabel('snoozed')).toBe('مؤجل');
    expect(getAlertTypeFilterLabel('all')).toBe('كل الأنواع');
    expect(getAlertDueLabel(-3)).toBe('منتهي منذ 3 أيام');
    expect(getAlertDueLabel(0)).toBe('مستحق اليوم');
    // Unknown types fall through to the raw key rather than rendering an i18n miss.
    expect(getAlertTypeLabel('made_up_type')).toBe('made_up_type');
    expect(getSeverityLabel('made_up')).toBe('made_up');
  });

  it('labels and filters the leave return alert types', () => {
    expect(getAlertTypeLabel('leave_return_due')).toBe('عودة من إجازة');
    expect(getAlertTypeLabel('leave_return_overdue')).toBe('متأخر عن العودة');
    expect(getAlertTypeLabel('exit_reentry_visa')).toBe('تأشيرة خروج وعودة');
    expect(ALERT_TYPE_FILTERS).toEqual(
      expect.arrayContaining(['leave_return_due', 'leave_return_overdue', 'exit_reentry_visa']),
    );
  });

  it('follows the UI language when it switches to English', async () => {
    await i18n.changeLanguage('en');

    expect(getAlertTypeLabel('residency')).toBe('Residency');
    expect(getSeverityLabel('urgent')).toBe('Urgent');
    expect(getWorkflowLabel('snoozed')).toBe('Snoozed');
    expect(getAlertTypeFilterLabel('expired_residency_cost')).toBe('Expired residency cost');
    expect(getAlertDueLabel(0)).toBe('Due today');
    expect(formatAlertCost(2_400)).toBe('2,400.00 SAR');
  });

  it('translates the renewal duration at render time, so it follows a language switch', async () => {
    // The builder used to bake this string at fetch time; react-query cached it, so the
    // field stayed Arabic inside an English page until the next refetch.
    expect(getRenewalDurationLabel('month', 3)).toBe('3 شهر');
    expect(getRenewalDurationLabel('year', 1)).toBe('سنة واحدة');
    expect(getRenewalDurationLabel('year', 2)).toBe('سنتان');
    expect(getRenewalDurationLabel('year', 3)).toBe('3 سنوات');

    await i18n.changeLanguage('en');
    expect(getRenewalDurationLabel('month', 3)).toBe('3 months');
    expect(getRenewalDurationLabel('year', 1)).toBe('1 year');
    expect(getRenewalDurationLabel('year', 2)).toBe('2 years');
  });

  it('renders no renewal duration when the record carries no cost', () => {
    expect(getRenewalDurationLabel(null, null)).toBeNull();
    expect(getRenewalDurationLabel('month', null)).toBeNull();
    expect(getRenewalDurationLabel(undefined, 3)).toBeNull();
  });

  it('searches the type label in both languages regardless of the UI language', () => {
    const residency = createAlert({ id: 'res', entityName: 'أحمد' });

    expect(filterAlerts([residency], { ...defaultFilters, search: 'إقامة' })).toEqual([residency]);
    expect(filterAlerts([residency], { ...defaultFilters, search: 'residency' })).toEqual([residency]);
    expect(filterAlerts([residency], { ...defaultFilters, search: 'insurance' })).toEqual([]);
  });
});
