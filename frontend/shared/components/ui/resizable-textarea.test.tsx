import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { ResizableTextarea } from './resizable-textarea';

describe('ResizableTextarea Audit & Debugging Tests', () => {
  it('connects labels without an explicit ID and keeps multiple fields distinct', () => {
    render(<><ResizableTextarea label="ملاحظات الصيانة" /><ResizableTextarea label="ملاحظات الفاتورة" /></>);
    const maintenance = screen.getByRole('textbox', { name: 'ملاحظات الصيانة' });
    const invoice = screen.getByLabelText('ملاحظات الفاتورة');
    expect(maintenance.id).toBeTruthy();
    expect(maintenance.id).not.toBe(invoice.id);
  });
  it('renders a <textarea> element with resize-y (resize: vertical) by default', () => {
    render(<ResizableTextarea placeholder="Type something..." />);
    const textarea = screen.getByPlaceholderText('Type something...');

    expect(textarea).toBeInTheDocument();
    expect(textarea).toHaveClass('resize-y');
  });

  it('supports resizeMode="none" to remove the resize handle', () => {
    render(<ResizableTextarea resizeMode="none" placeholder="Fixed height textarea" />);
    const textarea = screen.getByPlaceholderText('Fixed height textarea');

    expect(textarea).toHaveClass('resize-none');
    expect(textarea).not.toHaveClass('resize-y');
  });

  it('applies minHeight and maxHeight inline style bounds', () => {
    render(<ResizableTextarea minHeight={100} maxHeight={250} placeholder="Bounded textarea" />);
    const textarea = screen.getByPlaceholderText('Bounded textarea');

    expect(textarea).toHaveStyle({ minHeight: '100px', maxHeight: '250px' });
  });

  it('renders visual size grip overlay when resizeMode is enabled', () => {
    const { container } = render(<ResizableTextarea resizeMode="vertical" showCustomGripIcon={true} />);
    const gripOverlay = container.querySelector('[aria-hidden="true"]');

    expect(gripOverlay).toBeInTheDocument();
  });
});
