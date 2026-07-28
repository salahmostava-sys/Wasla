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
});
