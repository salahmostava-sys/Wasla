import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './button';

describe('Button component', () => {
  it('marks the rendered control so global fallback CSS does not resize it', () => {
    render(<Button>Save</Button>);

    expect(screen.getByRole('button', { name: 'Save' }).getAttribute('data-ds-control')).toBe('button');
  });

  it('renders button with children text', () => {
    render(<Button>حفظ التغييرات</Button>);
    expect(screen.getByRole('button', { name: 'حفظ التغييرات' })).toBeDefined();
  });

  it('handles click events', async () => {
    const handleClick = vi.fn();
    render(<Button onClick={handleClick}>حفظ</Button>);
    screen.getByRole('button', { name: 'حفظ' }).click();
    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  it('applies variant and size classes correctly', () => {
    render(
      <Button variant="destructive" size="sm">
        حذف
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'حذف' });

    // `bg-danger` is HeroUI's name for the token; tailwind.heroui.js maps it to the
    // app's `--destructive`, so this is the same red the class-based button used.
    expect(button).toHaveClass('bg-danger');
    expect(button).toHaveClass('h-8');
  });

  it('keeps one corner radius across sizes', () => {
    // HeroUI scales radius with size (`rounded-small` at sm, `rounded-large` at lg).
    // The app has a single button radius, so every size must land on the middle step.
    render(
      <>
        <Button size="sm">s</Button>
        <Button size="lg">l</Button>
      </>,
    );

    expect(screen.getByRole('button', { name: 's' })).toHaveClass('rounded-medium');
    expect(screen.getByRole('button', { name: 'l' })).toHaveClass('rounded-medium');
  });

  it('constrains icons and drops HeroUI’s minimum width', () => {
    // Both are load-bearing: lucide icons render at 24px unless sized down, and
    // HeroUI floors a medium button at `min-w-20` (80px), which is wider than the
    // toolbar and table-row buttons in this app.
    render(<Button>x</Button>);
    const button = screen.getByRole('button', { name: 'x' });

    expect(button).toHaveClass('[&_svg]:size-4');
    expect(button).toHaveClass('min-w-0');
    expect(button).not.toHaveClass('min-w-20');
  });

  it('disables through HeroUI rather than the bare attribute', () => {
    // HeroUI reads `isDisabled`, not `disabled`. Passing the native attribute
    // straight through would disable the element but leave it styled as enabled.
    render(<Button disabled>d</Button>);
    const button = screen.getByRole('button', { name: 'd' });

    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('data-disabled', 'true');
    expect(button).toHaveClass('opacity-disabled');
  });

  it('forwards an explicit submit type', () => {
    // HeroUI defaults to type="button" where a bare <button> defaults to "submit",
    // so the one form in the app that submits relies on this passing through.
    render(<Button type="submit">go</Button>);
    expect(screen.getByRole('button', { name: 'go' })).toHaveAttribute('type', 'submit');
  });
});
