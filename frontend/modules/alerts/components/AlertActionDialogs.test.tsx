import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '@app/i18n';
import type { Alert } from '@shared/lib/alertsBuilder';
import { DeferAlertDialog, parseDeferDays, MIN_DEFER_DAYS, MAX_DEFER_DAYS } from './DeferAlertDialog';
import { ResolveAlertDialog } from './ResolveAlertDialog';

const alert: Alert = {
  id: 'res-emp-1',
  type: 'residency',
  entityName: 'أحمد محمد',
  dueDate: '2026-09-01',
  daysLeft: 5,
  severity: 'urgent',
  resolved: false,
};

const noop = () => {};

afterEach(async () => {
  await i18n.changeLanguage('ar');
});

describe('parseDeferDays', () => {
  it.each([
    ['7', 7, false],
    ['365', 365, false],
    ['1', 1, false],
    ['0', 0, true],
    ['366', 366, true],
    ['-5', -5, true],
    ['', Number.NaN, true],
    ['abc', Number.NaN, true],
    ['1.5', 1.5, true],
    ['7days', Number.NaN, true],
    ['365.5', 365.5, true],
  ])('parses %s', (raw, days, invalid) => {
    const result = parseDeferDays(raw as string);
    expect(result.invalid).toBe(invalid);
    if (!invalid) expect(result.days).toBe(days);
  });

  it('bounds match the values the dialog advertises', () => {
    expect(MIN_DEFER_DAYS).toBe(1);
    expect(MAX_DEFER_DAYS).toBe(365);
  });
});

describe('DeferAlertDialog', () => {
  const renderDefer = (props: Partial<Parameters<typeof DeferAlertDialog>[0]> = {}) => render(
    <DeferAlertDialog
      alert={alert}
      days="7"
      onDaysChange={noop}
      saving={false}
      isRTL
      onClose={noop}
      onConfirm={noop}
      {...props}
    />,
  );

  it('confirms with the chosen duration and says when the alert comes back', () => {
    renderDefer();

    expect(screen.getByRole('button', { name: /تأجيل 7 أيام/ })).toBeEnabled();
    expect(screen.getByText(/يُخفى التنبيه ويعود تلقائياً/)).toBeInTheDocument();
  });

  it('blocks submission on an out-of-range duration instead of failing after the click', () => {
    renderDefer({ days: '400' });

    expect(screen.getByRole('button', { name: 'تأجيل' })).toBeDisabled();
    expect(screen.getByText(`أدخل عدداً صحيحاً من ${MIN_DEFER_DAYS} إلى ${MAX_DEFER_DAYS} يوماً.`)).toBeInTheDocument();
    expect(screen.getByLabelText('مدة التأجيل (أيام)')).toHaveAttribute('aria-invalid', 'true');
  });

  it('blocks submission on an empty duration', () => {
    renderDefer({ days: '' });

    expect(screen.getByRole('button', { name: 'تأجيل' })).toBeDisabled();
  });

  it('blocks fractional durations instead of silently rounding down', () => {
    const onConfirm = vi.fn();
    renderDefer({ days: '1.5', onConfirm });
    const confirm = screen.getByRole('button', { name: 'تأجيل' });
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('associates the label, bounds, and hint with the number field', () => {
    renderDefer();
    const field = screen.getByLabelText('مدة التأجيل (أيام)');

    expect(field).toHaveAttribute('min', String(MIN_DEFER_DAYS));
    expect(field).toHaveAttribute('max', String(MAX_DEFER_DAYS));
    expect(field).toHaveAttribute('aria-describedby', 'alert-defer-days-hint');
  });

  it('reports each preset the user picks', () => {
    const onDaysChange = vi.fn();
    renderDefer({ onDaysChange });

    fireEvent.click(screen.getByRole('button', { name: '30 يوماً' }));

    expect(onDaysChange).toHaveBeenCalledWith('30');
  });

  it('locks both buttons while saving so the request cannot be sent twice', () => {
    renderDefer({ saving: true });

    expect(screen.getByRole('button', { name: /تأجيل/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'إلغاء' })).toBeDisabled();
  });

  it('renders nothing when there is no alert to act on', () => {
    renderDefer({ alert: null });

    expect(screen.queryByText('تأجيل التنبيه')).not.toBeInTheDocument();
  });
});

describe('ResolveAlertDialog', () => {
  const renderResolve = (props: Partial<Parameters<typeof ResolveAlertDialog>[0]> = {}) => render(
    <ResolveAlertDialog
      alert={alert}
      note=""
      onNoteChange={noop}
      saving={false}
      isRTL
      onClose={noop}
      onConfirm={noop}
      {...props}
    />,
  );

  it('shows the alert being resolved and confirms', () => {
    const onConfirm = vi.fn();
    renderResolve({ onConfirm });

    expect(screen.getByText('إقامة')).toBeInTheDocument();
    expect(screen.getByText('أحمد محمد')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /تأكيد الحسم/ }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('locks both buttons while saving so the request cannot be sent twice', () => {
    renderResolve({ saving: true });

    expect(screen.getByRole('button', { name: /تأكيد الحسم/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'إلغاء' })).toBeDisabled();
  });

  it('passes the note back as the user types', () => {
    const onNoteChange = vi.fn();
    renderResolve({ onNoteChange });

    fireEvent.change(screen.getByPlaceholderText('اكتب ملاحظة...'), { target: { value: 'تم التجديد' } });

    expect(onNoteChange).toHaveBeenCalledWith('تم التجديد');
  });

  it('follows the UI direction', () => {
    const { container } = renderResolve({ isRTL: false });

    expect(container.ownerDocument.querySelector('[dir="ltr"]')).toBeTruthy();
  });
});
