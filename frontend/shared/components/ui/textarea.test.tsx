import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Textarea } from './textarea';

describe('Textarea component', () => {
  it('renders textarea element with placeholder', () => {
    render(<Textarea placeholder="أدخل الملاحظات هنا..." />);
    const textarea = screen.getByPlaceholderText('أدخل الملاحظات هنا...');
    expect(textarea).toBeDefined();
  });

  it('does not paint a second field surface on the nested textarea', () => {
    render(<Textarea aria-label="Notes" />);

    const textarea = screen.getByRole('textbox', { name: 'Notes' });
    const wrapper = document.querySelector<HTMLElement>('[data-slot="input-wrapper"]');

    expect(wrapper).not.toBeNull();
    expect(wrapper?.className).toContain('border-[var(--ds-field-border)]');
    expect(textarea.className).toContain('!bg-transparent');
    expect(textarea.className).toContain('!border-0');
    expect(textarea.className).toContain('!min-h-0');
  });
});
