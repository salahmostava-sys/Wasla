import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Autocomplete } from './autocomplete';

describe('Autocomplete component', () => {
  it('keeps the native search input transparent inside the shared field wrapper', () => {
    render(
      <Autocomplete
        aria-label="Employee"
        items={[{ value: '1', label: 'Employee one' }]}
        onSelect={vi.fn()}
      />,
    );

    const input = screen.getByRole('combobox', { name: 'Employee' });
    const wrapper = document.querySelector<HTMLElement>('[data-slot="input-wrapper"]');

    expect(wrapper).not.toBeNull();
    expect(wrapper?.className).toContain('border-[var(--ds-field-border)]');
    expect(input.className).toContain('!bg-transparent');
    expect(input.className).toContain('!border-0');
  });
});
