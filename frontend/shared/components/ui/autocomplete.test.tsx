import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Autocomplete } from './autocomplete';

describe('Autocomplete component', () => {
  it('is itself the field box, carrying the shared field chrome', () => {
    render(
      <Autocomplete
        aria-label="Employee"
        items={[{ value: '1', label: 'Employee one' }]}
        onSelect={vi.fn()}
      />,
    );

    const input = screen.getByRole('combobox', { name: 'Employee' });

    expect(input.className).toContain('border-field');
    expect(input.className).toContain('pointer-coarse:min-h-11');
  });
});
