import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Badge } from './badge';

describe('Badge component', () => {
  it('renders badge text with default variant', () => {
    render(<Badge>نشط</Badge>);

    expect(screen.getByText('نشط')).toBeDefined();
    expect(screen.getByText('نشط')).toHaveClass('bg-primary');
  });

  it('applies destructive variant styles', () => {
    render(<Badge variant="destructive">ملغى</Badge>);

    expect(screen.getByText('ملغى')).toHaveClass('bg-destructive');
  });

  it('keeps the label bold', () => {
    render(<Badge>نشط</Badge>);

    expect(screen.getByText('نشط')).toHaveClass('font-bold');
  });

  it('passes a caller gap through to the badge element itself', () => {
    render(
      <Badge variant="outline" className="gap-1">
        <span>icon</span>
        label
      </Badge>,
    );

    const badge = screen.getByText('icon').parentElement;
    expect(badge).toHaveClass('inline-flex', 'items-center', 'gap-1');
  });
});
