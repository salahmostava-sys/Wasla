import { describe, expect, it } from 'vitest';
import {
  TOAST_ERROR_GENERIC,
  TOAST_SESSION_EXPIRED,
  TOAST_SESSION_WARNING,
  TOAST_SUCCESS_ACTION,
  TOAST_SUCCESS_ADD,
  TOAST_SUCCESS_EDIT,
  TOAST_SUCCESS_OPERATION,
} from './toastMessages';

describe('toastMessages constants', () => {
  it('exports standardized Arabic toast messages', () => {
    expect(TOAST_SUCCESS_ADD).toBe('تمت الإضافة بنجاح');
    expect(TOAST_SUCCESS_EDIT).toBe('تم التعديل بنجاح');
    expect(TOAST_SUCCESS_ACTION).toBe('تم الإجراء بنجاح');
    expect(TOAST_SUCCESS_OPERATION).toBe('تمت العملية بنجاح');
    expect(TOAST_ERROR_GENERIC).toBe('حدث خطأ، يرجى المحاولة مرة أخرى');
    expect(TOAST_SESSION_WARNING).toContain('ستنتهي جلستك');
    expect(TOAST_SESSION_EXPIRED).toContain('تم تسجيل الخروج');
  });
});
