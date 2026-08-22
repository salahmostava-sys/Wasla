import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildOperationsExpiryAlerts,
  formatOperationsAlert,
  thresholdForDaysRemaining,
} from './alerts.js';

test('alert thresholds match configured milestones and collapse all overdue dates', () => {
  const thresholds = [60, 30, 15, 7, 0, -1];
  assert.equal(thresholdForDaysRemaining(30, thresholds), '30');
  assert.equal(thresholdForDaysRemaining(29, thresholds), null);
  assert.equal(thresholdForDaysRemaining(0, thresholds), '0');
  assert.equal(thresholdForDaysRemaining(-12, thresholds), 'expired');
});

test('expiry alerts use real fields and stable dedupe keys', () => {
  const alerts = buildOperationsExpiryAlerts({
    today: '2026-08-21',
    thresholds: [30, 7, 0, -1],
    employees: [{
      id: 'e1', name: 'Ahmed', residency_expiry: '2026-09-20',
      license_expiry: '2026-08-28', health_insurance_expiry: null,
    }],
    vehicles: [{ id: 'v1', plate_number: 'ABC', insurance_expiry: '2026-08-20' }],
    platformAccounts: [{ id: 'p1', account_username: 'rider-1', iqama_expiry_date: '2026-09-20' }],
  });

  assert.deepEqual(alerts.map((alert) => alert.alertKey), [
    'employee:e1:residency:2026-09-20:30',
    'employee:e1:driving_license:2026-08-28:7',
    'vehicle:v1:insurance:2026-08-20:expired',
    'platform_account:p1:iqama:2026-09-20:30',
  ]);
  assert.ok(alerts.every((alert) => alert.cost === null));
});

test('bilingual alert formatting contains both complete locales and no invented cost', () => {
  const alert = {
    subjectName: 'Ahmed', documentNameAr: 'الإقامة', documentNameEn: 'Iqama',
    expiryDate: '2026-09-20', daysRemaining: 30, cost: null,
  };
  const text = formatOperationsAlert(alert, 'bilingual');
  assert.match(text, /الإقامة/u);
  assert.match(text, /Iqama/u);
  assert.match(text, /التكلفة غير متاحة/u);
  assert.match(text, /Cost unavailable/u);
});
