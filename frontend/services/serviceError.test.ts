import { beforeEach, describe, it, expect, vi } from 'vitest';
import { ServiceError, toServiceError, throwIfError, getErrorMessage } from '@services/serviceError';

const sentryMocks = vi.hoisted(() => ({
  captureException: vi.fn(),
}));

vi.mock('@sentry/react', () => sentryMocks);

describe('serviceError', () => {
  beforeEach(() => {
    sentryMocks.captureException.mockClear();
  });

  describe('ServiceError', () => {
    it('should create error with message', () => {
      const error = new ServiceError('Test error');
      expect(error.message).toBe('Test error');
      expect(error.name).toBe('ServiceError');
    });

    it('should store cause', () => {
      const cause = new Error('Original error');
      const error = new ServiceError('Wrapped error', cause);
      expect(error.cause).toBe(cause);
    });
  });

  describe('toServiceError', () => {
    it('should return ServiceError as-is', () => {
      const original = new ServiceError('Test');
      const result = toServiceError(original);
      expect(result).toBe(original);
    });

    it('should wrap Error objects', () => {
      const original = new Error('Original error');
      const result = toServiceError(original);
      expect(result).toBeInstanceOf(ServiceError);
      expect(result.message).toBe('Original error');
      expect(result.cause).toBe(original);
    });

    it.each([
      ['Operator does not exist: date = integer', 'تعذر معالجة البيانات بسبب عدم توافق في أنواع الحقول.'],
      ['Permission denied for table employees', 'عذراً، لا تملك الصلاحيات الكافية لتنفيذ هذه العملية.'],
      ['violates foreign key constraint', 'لا يمكن إتمام العملية لارتباط هذا السجل ببيانات أخرى في النظام.'],
      ['duplicate key value violates unique constraint', 'هذا السجل موجود مسبقاً.'],
      ['Vehicle already has a custodian during this period', 'لا يمكن تسليم المركبة لأنها مسلّمة حالياً لمندوب أو لجهة إيجار. سجّل الإعادة أولاً ثم حاول مرة أخرى.'],
      ['Replacing maintenance parts requires maintenance delete permission', 'تغيير قطع الغيار يتطلب صلاحية حذف في الصيانة. لم يتم حفظ أي تغيير.'],
      ['canceling statement due to statement timeout', 'انتهى وقت الاتصال بالخادم، يرجى المحاولة لاحقاً.'],
      ['Replacing salary scheme tiers requires salary scheme delete permission', 'تعديل شرائح المخطط يتطلب صلاحية حذف مخططات الرواتب. لم يتم حفظ أي تغيير.'],
      ['Cannot assign salary scheme to the requested app', 'تعذّر ربط المخطط بالمنصة المحددة، لم يتم حفظ المخطط.'],
      ['This shift month is locked. Unlock it before editing.', 'هذا الشهر مقفل، لا يمكن تعديل الورديات. افتح الشهر أولاً ثم حاول مرة أخرى.'],
      ['The same part cannot be listed with different unit costs', 'لا يمكن إدراج نفس القطعة أكثر من مرة بتكلفة مختلفة. وحّد التكلفة أو ادمج الكميات.'],
    ])('maps the audit-remediation RPC error "%s" to a user-facing message', (raw, expected) => {
      const result = toServiceError({ message: raw, code: '42501' });
      expect(result.message).toBe(expected);
    });

    it('reports each service failure to Sentry once', () => {
      // Regression: duplicate reporting contributed to Sentry 429 responses on 2026-09-10.
      const original = new Error('Production failure');
      toServiceError(original, 'leaveService.getBalances');

      expect(sentryMocks.captureException).toHaveBeenCalledTimes(1);
      expect(sentryMocks.captureException).toHaveBeenCalledWith(
        original,
        expect.objectContaining({
          extra: expect.objectContaining({
            meta: { context: 'leaveService.getBalances' },
          }),
        }),
      );
    });

    it('should extract message from objects', () => {
      const error = { message: 'Error message' };
      const result = toServiceError(error);
      expect(result.message).toBe('Error message');
    });

    it('should use context when provided', () => {
      const result = toServiceError(null, 'test.action');
      expect(result.message).toBe('Service failure: test.action');
    });

    it('should use default message when no context', () => {
      const result = toServiceError(null);
      expect(result.message).toBe('Service failure');
    });

    it('should handle Edge Function errors', () => {
      const error = {
        message: 'Edge Function returned a non-2xx status code',
        context: { error: 'Actual error message' },
      };
      const result = toServiceError(error);
      expect(result.message).toBe('Actual error message');
    });

    it('should fallback for Edge Function without context', () => {
      const error = {
        message: 'Edge Function returned a non-2xx status code',
      };
      const result = toServiceError(error);
      expect(result.message).toBe('Edge Function returned a non-2xx status code');
    });
  });

  describe('throwIfError', () => {
    it('should throw ServiceError if error exists', () => {
      const error = new Error('Test error');
      expect(() => throwIfError(error, 'test.action')).toThrow(ServiceError);
    });

    it('should not throw if error is null', () => {
      expect(() => throwIfError(null, 'test.action')).not.toThrow();
    });

    it('should not throw if error is undefined', () => {
      expect(() => throwIfError(undefined, 'test.action')).not.toThrow();
    });
  });

  describe('getErrorMessage', () => {
    it('should extract message from ServiceError', () => {
      const error = new ServiceError('Service error message');
      expect(getErrorMessage(error)).toBe('Service error message');
    });

    it('should extract message from Error', () => {
      const error = new Error('Error message');
      expect(getErrorMessage(error)).toBe('Error message');
    });

    it('should handle string errors', () => {
      expect(getErrorMessage('String error')).toBe('String error');
    });

    it('should use fallback for unknown errors', () => {
      expect(getErrorMessage(null)).toBe('حدث خطأ غير متوقع');
      expect(getErrorMessage(undefined)).toBe('حدث خطأ غير متوقع');
      expect(getErrorMessage({})).toBe('حدث خطأ غير متوقع');
    });

    it('should use custom fallback', () => {
      expect(getErrorMessage(null, 'Custom fallback')).toBe('Custom fallback');
    });

    it('should ignore empty strings', () => {
      expect(getErrorMessage('')).toBe('حدث خطأ غير متوقع');
      expect(getErrorMessage('   ')).toBe('حدث خطأ غير متوقع');
    });
  });
});
