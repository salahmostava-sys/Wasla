import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Label } from './label';

describe('Label component', () => {
  it('renders label with text content', () => {
    render(<Label htmlFor="emp-name">اسم الموظف</Label>);
    const label = screen.getByText('اسم الموظف');
    expect(label).toBeDefined();
    expect(label).toHaveAttribute('for', 'emp-name');
  });

  it('draws a required marker that assistive tech does not read as "star"', () => {
    const { container } = render(<Label htmlFor="emp-name" required>اسم الموظف</Label>);

    const marker = container.querySelector('[data-slot="required-marker"]');
    expect(marker).toHaveTextContent('*');
    expect(marker).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('label')).toHaveAttribute('for', 'emp-name');
  });

  it('draws no marker for an optional field', () => {
    const { container } = render(<Label>ملاحظات</Label>);
    expect(container.querySelector('[data-slot="required-marker"]')).toBeNull();
  });
});
