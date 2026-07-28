import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Switch } from './switch';

describe('Switch component', () => {
  it('renders switch input with accessible role', () => {
    render(<Switch aria-label="تفعيل الحساب" />);
    const switchEl = screen.getByRole('switch', { name: 'تفعيل الحساب' });
    expect(switchEl).toBeDefined();
  });
});
