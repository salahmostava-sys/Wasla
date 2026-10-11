import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Input } from '@shared/components/ui/input';
import { focusInlineEditor } from './focusInlineEditor';

describe('inline editor focus', () => {
  it('focuses a newly opened editor without reclaiming focus on a rerender', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <>
        <Input aria-label="Edit amount" ref={focusInlineEditor} value="12" onChange={onChange} />
        <button type="button">Save</button>
      </>,
    );
    expect(screen.getByRole('textbox', { name: 'Edit amount' })).toHaveFocus();

    const saveButton = screen.getByRole('button', { name: 'Save' });
    act(() => saveButton.focus());
    rerender(
      <>
        <Input aria-label="Edit amount" ref={focusInlineEditor} value="123" onChange={onChange} />
        <button type="button">Save</button>
      </>,
    );
    expect(saveButton).toHaveFocus();
  });

  it('focuses the replacement editor after the previous one closes', () => {
    const { rerender } = render(<Input key="first" aria-label="First" ref={focusInlineEditor} />);
    expect(screen.getByRole('textbox', { name: 'First' })).toHaveFocus();
    rerender(<Input key="second" aria-label="Second" ref={focusInlineEditor} />);
    expect(screen.getByRole('textbox', { name: 'Second' })).toHaveFocus();
  });
});
