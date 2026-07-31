import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Badge } from './badge';

/** HeroUI's Chip puts the label in a content span, so the styled root is its parent. */
const rootOf = (label: string) => screen.getByText(label).parentElement;

describe('Badge component', () => {
  it('renders badge text with default variant', () => {
    render(<Badge>نشط</Badge>);

    expect(screen.getByText('نشط')).toBeDefined();
    expect(rootOf('نشط')).toHaveClass('bg-primary');
  });

  it('applies destructive variant styles', () => {
    render(<Badge variant="destructive">ملغى</Badge>);

    // `bg-danger` is HeroUI's name for the token; tailwind.heroui.js maps it to the
    // app's `--destructive`, so this is the same red the class-based badge used.
    expect(rootOf('ملغى')).toHaveClass('bg-danger');
  });

  it('keeps the label bold instead of inheriting Chip content weight', () => {
    // Regression guard: Chip's content span ships `font-normal`, which sits closer
    // to the text than the root's `font-bold` and would otherwise win. It must be
    // *displaced* — a class tailwind-merge does not recognise as a font-weight
    // leaves `font-normal` in place and lets CSS order pick the winner.
    render(<Badge>نشط</Badge>);

    expect(screen.getByText('نشط')).toHaveClass('font-bold');
    expect(screen.getByText('نشط')).not.toHaveClass('font-normal');
  });

  it('passes a caller gap through to the element the children live in', () => {
    // `<Badge className="gap-1"><Icon />text</Badge>` is used to space an icon from
    // its label, which only works if the content span is a flex row that inherits it.
    render(
      <Badge variant="outline" className="gap-1">
        <span>icon</span>
        label
      </Badge>,
    );

    const content = screen.getByText('icon').parentElement;
    expect(content).toHaveClass('flex', 'items-center', 'gap-[inherit]');
    expect(content?.parentElement).toHaveClass('gap-1');
  });
});
