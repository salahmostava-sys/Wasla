import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';

describe('Select component', () => {
  it('puts the design-system field chrome on HeroUI trigger rather than a nested control', () => {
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

    const trigger = document.querySelector<HTMLElement>('[data-slot="trigger"]');

    expect(trigger).not.toBeNull();
    expect(trigger?.className).toContain('border-[var(--ds-field-border)]');
    expect(trigger?.className).toContain('bg-[var(--ds-field-bg)]');
  });
});
