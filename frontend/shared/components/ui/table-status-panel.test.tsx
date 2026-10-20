import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TableStatusPanel } from './table-status-panel';

describe('TableStatusPanel', () => {
  it('announces errors and exposes a retry action', () => {
    const onRetry = vi.fn();
    render(
      <TableStatusPanel
        status="error"
        title="تعذر تحميل البيانات"
        description="تحقق من الاتصال"
        actionLabel="إعادة المحاولة"
        onAction={onRetry}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('تحقق من الاتصال');
    fireEvent.click(screen.getByRole('button', { name: 'إعادة المحاولة' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('announces an empty result without rendering an action', () => {
    render(<TableStatusPanel status="empty" title="لا توجد سجلات" />);

    expect(screen.getByRole('status')).toHaveTextContent('لا توجد سجلات');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('draws loading as shimmer rows, not a spinner, and still announces the title', () => {
    const { container } = render(<TableStatusPanel status="loading" title="جاري التحميل..." />);

    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(status).toHaveTextContent('جاري التحميل...');
    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThanOrEqual(3);
    expect(container.querySelector('.animate-spin')).toBeNull();
    expect(container.querySelector('.lucide-loader-circle, .lucide-loader2')).toBeNull();
  });
});
