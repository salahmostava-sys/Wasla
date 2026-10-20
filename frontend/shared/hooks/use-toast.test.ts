import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { toast as sonnerToast } from '@shared/components/ui/sonner';
import { toast, useToast } from './use-toast';

vi.mock('@shared/components/ui/sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    message: vi.fn(),
    dismiss: vi.fn(),
  },
}));

describe('useToast hook & legacy toast adapter', () => {
  it('maps legacy toast success payload to sonner.success', () => {
    toast({ title: 'نجاح التحديث', description: 'تمت المعالجة' });
    expect(sonnerToast.success).toHaveBeenCalledWith('نجاح التحديث', {
      description: 'تمت المعالجة',
    });
  });

  it('maps legacy toast destructive payload to sonner.error', () => {
    toast({ title: 'فشل التحديث', variant: 'destructive' });
    expect(sonnerToast.error).toHaveBeenCalled();
  });

  it('useToast returns empty toasts list and dismiss handler', () => {
    const { result } = renderHook(() => useToast());
    expect(result.current.toasts).toEqual([]);
    result.current.dismiss('t1');
    expect(sonnerToast.dismiss).toHaveBeenCalledWith('t1');
  });
});

describe('legacy toast adapter keeps the real message', () => {
  it('shows the specific error title instead of a generic one', () => {
    toast({ title: 'تم التحويل مسبقاً', description: 'يوجد سلفة نشطة', variant: 'destructive' });
    expect(sonnerToast.error).toHaveBeenCalledWith('تم التحويل مسبقاً', { description: 'يوجد سلفة نشطة' });
  });

  it('routes warning and info variants away from the success style', () => {
    toast({ title: 'تم إنشاء السلفة', description: 'تعذر ربط المخالفة', variant: 'warning' });
    expect(sonnerToast.warning).toHaveBeenCalledWith('تم إنشاء السلفة', { description: 'تعذر ربط المخالفة' });
    toast({ title: 'تم التحويل مسبقاً', variant: 'info' });
    expect(sonnerToast.message).toHaveBeenCalledWith('تم التحويل مسبقاً', undefined);
  });
});
