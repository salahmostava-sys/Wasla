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

    expect(button).toHaveClass('bg-destructive');
    expect(button).toHaveClass('h-8');
  });

  it('keeps one corner radius across sizes', () => {
    render(
      <>
        <Button size="sm">s</Button>
        <Button size="lg">l</Button>
      </>,
    );

    expect(screen.getByRole('button', { name: 's' })).toHaveClass('rounded-lg');
    expect(screen.getByRole('button', { name: 'l' })).toHaveClass('rounded-lg');
  });

  it('constrains icons and has no minimum width', () => {
    // Both are load-bearing: lucide icons render at 24px unless sized down, and
    // toolbar and table-row buttons in this app are narrower than 80px.
    render(<Button>x</Button>);
    const button = screen.getByRole('button', { name: 'x' });

    expect(button).toHaveClass('[&_svg]:size-4');
    expect(button).toHaveClass('min-w-0');
    expect(button).not.toHaveClass('min-w-20');
  });

  it('disables with the native attribute and dims itself', () => {
    render(<Button disabled>d</Button>);
    const button = screen.getByRole('button', { name: 'd' });

    expect(button).toBeDisabled();
    expect(button).toHaveClass('disabled:opacity-50');
  });

  it('defaults to type="button" and renders a polymorphic `as` element without a native disabled', () => {
    const { rerender } = render(<Button>x</Button>);
    expect(screen.getByRole('button', { name: 'x' })).toHaveAttribute('type', 'button');

    rerender(
      <Button as="a" href="/x" disabled>
        link
      </Button>,
    );
    const link = screen.getByRole('link', { name: 'link' });
    expect(link).toHaveAttribute('aria-disabled', 'true');
    expect(link).not.toHaveAttribute('type');
  });

  it('forwards an explicit submit type', () => {
    // The default is type="button", so the one form in the app that submits relies
    // on an explicit type passing through.
    render(<Button type="submit">go</Button>);
    expect(screen.getByRole('button', { name: 'go' })).toHaveAttribute('type', 'submit');
  });
});
