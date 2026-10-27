import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';

describe('Select component', () => {
  it('puts the design-system field chrome on the trigger button itself', () => {
    render(
      <Select>
        <SelectTrigger>
          <SelectValue placeholder="Choose" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="one">One</SelectItem>
        </SelectContent>
      </Select>,
    );

    const trigger = screen.getByRole('button', { name: /Choose/ });

    expect(trigger).toHaveAttribute('data-ds-control', 'select');
    expect(trigger?.className).toContain('border-[var(--ds-field-border)]');
    expect(trigger?.className).toContain('bg-[var(--ds-field-bg)]');
  });
});
