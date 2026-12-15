import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ColorBadge } from './ColorBadge';

describe('ColorBadge component', () => {
  it('renders label with muted fallback styling when colors are omitted', () => {
    render(<ColorBadge label="أمر تجريبي" />);
    const badge = screen.getByText('أمر تجريبي');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveClass('bg-muted', 'border-border', 'text-muted-foreground');
    expect(badge.style.getPropertyValue('--cbg')).toBe('');
  });

  it('applies custom background and text color CSS variables when provided', () => {
    render(<ColorBadge label="VIP" bg="#ff0000" fg="#ffffff" />);
    const badge = screen.getByText('VIP');
    expect(badge).toBeInTheDocument();
    expect(badge.style.getPropertyValue('--cbg')).toBe('#ff0000');
    expect(badge.style.getPropertyValue('--cbd')).toBe('#ff0000');
    expect(badge.style.getPropertyValue('--cfg')).toBe('#ffffff');
    expect(badge).not.toHaveClass('bg-muted');
  });
});
