import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from './button';
import { Input } from './input';
import { OverflowMenu, HamburgerButton } from './overflow-menu';
import { PaginationLink, PaginationNext } from './pagination';
import { Tabs, TabsList, TabsTrigger } from './tabs';
import { FIELD_CHROME, TEXTAREA_CHROME, TRIGGER_CHROME } from './field-chrome';
import { TOUCH_TARGET } from './touch-target';

/**
 * DESIGN.md §6 — 44×44px tap targets on touch. jsdom cannot evaluate
 * `@media (pointer: coarse)`, so these tests lock the classes that compile to it;
 * the media query itself is Tailwind's `pointer-coarse:` variant.
 */
const expectTouchFloor = (element: HTMLElement) => {
  expect(element).toHaveClass('pointer-coarse:min-h-11');
  expect(element).toHaveClass('pointer-coarse:min-w-11');
};

describe('44px touch targets on coarse pointers', () => {
  it('exposes one class list for the floor', () => {
    expect(TOUCH_TARGET).toBe('pointer-coarse:min-h-11 pointer-coarse:min-w-11');
  });

  it('gives every Button size the floor while keeping the compact desktop height', () => {
    render(
      <>
        <Button>default</Button>
        <Button size="sm">small</Button>
        <Button size="icon" aria-label="icon" />
        <Button size="sm" className="h-7 w-7 p-0">tiny</Button>
      </>,
    );

    for (const name of ['default', 'small', 'icon', 'tiny']) {
      expectTouchFloor(screen.getByRole('button', { name }));
    }
    // Desktop look is unchanged: the compact heights are still the base classes.
    expect(screen.getByRole('button', { name: 'default' })).toHaveClass('h-[38px]');
    expect(screen.getByRole('button', { name: 'small' })).toHaveClass('h-8');
    expect(screen.getByRole('button', { name: 'tiny' })).toHaveClass('h-7');
  });

  it('applies the floor to tabs, pagination links and the overflow menu', () => {
    render(
      <>
        <Tabs defaultValue="a">
          <TabsList>
            <TabsTrigger value="a">tab-a</TabsTrigger>
          </TabsList>
        </Tabs>
        <PaginationLink>7</PaginationLink>
        <PaginationNext />
        <OverflowMenu label="row options" items={[{ id: 'edit', label: 'Edit row' }]} />
        <HamburgerButton targetDrawerId="drawer" />
      </>,
    );

    expectTouchFloor(screen.getByRole('tab', { name: 'tab-a' }));
    expectTouchFloor(screen.getByRole('button', { name: '7' }));
    expectTouchFloor(screen.getByRole('button', { name: 'row options' }));
    expectTouchFloor(screen.getByRole('button', { name: 'Open main navigation menu' }));

    fireEvent.click(screen.getByRole('button', { name: 'row options' }));
    expect(screen.getByRole('menuitem', { name: 'Edit row' })).toHaveClass('pointer-coarse:min-h-11');
  });

  it('lifts single-line fields and select triggers, but not the taller textarea', () => {
    expect(FIELD_CHROME).toContain('pointer-coarse:min-h-11');
    expect(TRIGGER_CHROME).toContain('pointer-coarse:min-h-11');
    // The textarea's 80px floor is already taller; a 44px min-height would undercut it.
    expect(TEXTAREA_CHROME).not.toContain('pointer-coarse:min-h-11');

    const { container } = render(<Input aria-label="search" />);
    expect(container.querySelector('[data-slot="input-wrapper"]')).toHaveClass('pointer-coarse:min-h-11');
  });
});
