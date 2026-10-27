import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Textarea } from './textarea';

describe('Textarea component', () => {
  it('renders textarea element with placeholder', () => {
    render(<Textarea placeholder="أدخل الملاحظات هنا..." />);
    const textarea = screen.getByPlaceholderText('أدخل الملاحظات هنا...');
    expect(textarea).toBeDefined();
  });

  it('is itself the field box, with an 80px floor and no resize handle by default', () => {
    render(<Textarea aria-label="Notes" />);

    const textarea = screen.getByRole('textbox', { name: 'Notes' });

    expect(textarea.className).toContain('border-[var(--ds-field-border)]');
    expect(textarea.className).toContain('min-h-[80px]');
    expect(textarea).toHaveClass('resize-none');
  });

  it('lets a caller opt back into resizing', () => {
    render(<Textarea aria-label="Notes" inputClassName="resize-y" />);
    expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveClass('resize-y');
    expect(screen.getByRole('textbox', { name: 'Notes' })).not.toHaveClass('resize-none');
  });
});
