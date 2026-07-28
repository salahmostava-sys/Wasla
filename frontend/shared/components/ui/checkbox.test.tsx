import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Checkbox } from './checkbox';

describe('Checkbox component', () => {
  it('renders checkbox element', () => {
    render(<Checkbox aria-label="موافق على الشروط" />);
    const checkbox = screen.getByRole('checkbox', { name: 'موافق على الشروط' });
    expect(checkbox).toBeDefined();
  });
});
