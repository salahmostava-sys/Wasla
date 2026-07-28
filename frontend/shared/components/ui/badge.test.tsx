import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Badge } from './badge';

describe('Badge component', () => {
  it('renders badge text with default variant', () => {
    render(<Badge>نشط</Badge>);
    const badge = screen.getByText('نشط');
    expect(badge).toBeDefined();
    expect(badge).toHaveClass('bg-primary');
  });

  it('applies destructive variant styles', () => {
    render(<Badge variant="destructive">ملغى</Badge>);
    const badge = screen.getByText('ملغى');
    expect(badge).toHaveClass('bg-destructive');
  });
});
