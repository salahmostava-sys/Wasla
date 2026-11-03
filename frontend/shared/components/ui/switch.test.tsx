import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Switch } from './switch';

describe('Switch component', () => {
  it('renders switch input with accessible role', () => {
    render(<Switch aria-label="تفعيل الحساب" />);
    const switchEl = screen.getByRole('switch', { name: 'تفعيل الحساب' });
    expect(switchEl).toBeDefined();
  });

  it("lets a dense thumb override replace the default travel instead of stacking a margin", () => {
    const thumbOf = (classNames?: { thumb?: string }) => {
      const { container, unmount } = render(<Switch aria-label="x" classNames={classNames} />);
      const cls = container.querySelector("span span")?.className ?? "";
      unmount();
      return cls;
    };
    const base = thumbOf();
    expect(base).toContain("group-selected:translate-x-[calc(var(--dir-sign)*1.25rem)]");
    const dense = thumbOf({ thumb: "w-3 h-3 group-selected:translate-x-[calc(var(--dir-sign)*0.75rem)]" });
    expect(dense).toContain("group-selected:translate-x-[calc(var(--dir-sign)*0.75rem)]");
    expect(dense).not.toContain("1.25rem");
    expect(dense).not.toMatch(/(^|\s)(group-selected:)?ms-/);
  });
});
