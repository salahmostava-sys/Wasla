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

  it('uses the visible label instead of the example placeholder', () => {
    render(<BaseInput label="البريد الإلكتروني" placeholder="name@company.com" />);
    expect(screen.getByRole('textbox', { name: 'البريد الإلكتروني' })).toBeInTheDocument();
  });
});
