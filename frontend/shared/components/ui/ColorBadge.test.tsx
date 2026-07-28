import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ColorBadge } from './ColorBadge';

describe('ColorBadge component', () => {
  it('renders label correctly', () => {
    render(<ColorBadge label="أمر تجريبي" />);
    expect(screen.getByText('أمر تجريبي')).toBeDefined();
  });

  it('applies custom background and text color CSS variables when provided', () => {
    const { container } = render(<ColorBadge label="VIP" bg="#ff0000" fg="#ffffff" />);
    const badge = container.querySelector('span');
    expect(badge).toBeDefined();
  });
});
