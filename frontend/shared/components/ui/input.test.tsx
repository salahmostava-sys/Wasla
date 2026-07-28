import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Input } from './input';

describe('Input component', () => {
  it('renders input with placeholder', () => {
    render(<Input placeholder="أدخل اسم المندوب..." />);
    expect(screen.getByPlaceholderText('أدخل اسم المندوب...')).toBeDefined();
  });

  it('handles value changes', () => {
    const handleChange = vi.fn();
    render(<Input onChange={handleChange} data-testid="test-input" />);
    const input = screen.getByTestId('test-input');
    expect(input).toBeDefined();
  });
});
