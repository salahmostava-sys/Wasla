import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BaseInput } from './base-input';

describe('BaseInput component', () => {
  it('renders label linked with input id', () => {
    render(<BaseInput label="البريد الإلكتروني" id="email-input" placeholder="user@example.com" />);
    const label = screen.getByText('البريد الإلكتروني');
    expect(label).toHaveAttribute('for', 'email-input');
    expect(screen.getByPlaceholderText('user@example.com')).toHaveAttribute('id', 'email-input');
  });

  it('renders error message and aria-invalid attribute when error is present', () => {
    render(<BaseInput label="رقم الهاتف" error="رقم الهاتف غير صحيح" />);
    const errorText = screen.getByText('رقم الهاتف غير صحيح');
    expect(errorText).toBeDefined();
    const input = screen.getByRole('textbox');
    expect(input).toHaveAttribute('aria-invalid', 'true');
  });

  it('keeps the destructive border on a focused invalid field', () => {
    render(<BaseInput label="رقم الهاتف" error="رقم الهاتف غير صحيح" />);
    const input = screen.getByRole('textbox');
    expect(input.className).toContain('focus:border-destructive');
    expect(input.className).toContain('data-[focused]:border-destructive');
  });

  it('announces a required field and hides the visual asterisk from assistive tech', () => {
    const { container } = render(<BaseInput label="الاسم" required />);

    expect(screen.getByRole('textbox', { name: 'الاسم' })).toHaveAttribute('aria-required', 'true');
    const marker = container.querySelector('[data-slot="required-marker"]');
    expect(marker).toHaveTextContent('*');
    expect(marker).toHaveAttribute('aria-hidden', 'true');
  });

  it('does not mark an optional field as required', () => {
    const { container } = render(<BaseInput label="ملاحظات" />);

    expect(screen.getByRole('textbox', { name: 'ملاحظات' })).not.toHaveAttribute('aria-required');
    expect(container.querySelector('[data-slot="required-marker"]')).toBeNull();
  });

  it('uses the visible label instead of the example placeholder', () => {
    render(<BaseInput label="البريد الإلكتروني" placeholder="name@company.com" />);
    expect(screen.getByRole('textbox', { name: 'البريد الإلكتروني' })).toBeInTheDocument();
  });
});
