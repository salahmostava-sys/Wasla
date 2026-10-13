import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Button } from './button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './dropdown-menu';

/**
 * These cover the wiring that the adapter has to get right and that no page test would
 * notice failing quietly: the trigger actually opening HeroUI's menu, an item's
 * `onClick` surviving the translation to HeroUI's press handling, and a checkbox menu
 * keeping its own open/selection semantics.
 */

/**
 * HeroUI activates on *press*, which react-aria derives from a whole pointer sequence —
 * a bare `fireEvent.click` leaves the menu shut. jsdom does define `PointerEvent`, so
 * react-aria takes its pointer path and needs a matching down/up pair; the trailing
 * click is what a real browser would send afterwards.
 */
const press = (element: HTMLElement) => {
  const pointer = { button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  fireEvent.pointerDown(element, pointer);
  fireEvent.pointerUp(element, pointer);
  fireEvent.click(element, { button: 0, detail: 1 });
};

const openMenu = (name: string | RegExp) => press(screen.getByRole('button', { name }));

describe('DropdownMenu', () => {
  it.each(['pointer', 'keyboard', 'virtual'] as const)(
    'activates a normal action once in a checkbox menu using %s input',
    async (input) => {
      // HeroUI 2.8 migration regression: selection and item press handling both
      // invoked actions in mixed menus, including the salary column controls.
      const onAction = vi.fn();
      const onCheckedChange = vi.fn();
      render(
        <DropdownMenu>
          <DropdownMenuTrigger>
            <Button>خيارات</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuCheckboxItem checked onCheckedChange={onCheckedChange}>
              الاسم
            </DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onAction}>إعادة الضبط</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>,
      );
      openMenu('خيارات');
      const item = await screen.findByRole('menuitemcheckbox', { name: 'إعادة الضبط' });
      if (input === 'pointer') press(item);
      else if (input === 'keyboard') {
        item.focus();
        fireEvent.keyDown(item, { key: 'Enter', code: 'Enter' });
        fireEvent.keyUp(item, { key: 'Enter', code: 'Enter' });
      } else fireEvent.click(item);
      await waitFor(() => expect(onAction).toHaveBeenCalledOnce());
      expect(onCheckedChange).not.toHaveBeenCalled();
      expect(screen.getByRole('menu')).toBeInTheDocument();
    },
  );

  it('opens from its trigger and runs an item’s onClick', async () => {
    const onExport = vi.fn();

    render(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button>الإجراءات</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={onExport}>تصدير</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    expect(screen.queryByRole('menu')).toBeNull();
    openMenu('الإجراءات');

    const item = await screen.findByRole('menuitem', { name: 'تصدير' });
    fireEvent.click(item);

    await waitFor(() => expect(onExport).toHaveBeenCalledTimes(1));
  });

  it('turns a label and separator into a titled section', async () => {
    render(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button>الأعمدة</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuLabel>إظهار/إخفاء الأعمدة</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem>الاسم</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    openMenu('الأعمدة');

    // HeroUI has no standalone label; the text becomes a section heading instead.
    expect(await screen.findByText('إظهار/إخفاء الأعمدة')).toBeInTheDocument();
    expect(await screen.findByRole('menuitem', { name: 'الاسم' })).toBeInTheDocument();
  });

  it('reports checkbox toggles and stays open', async () => {
    const onCheckedChange = vi.fn();

    render(
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button>الأعمدة</Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuCheckboxItem checked onCheckedChange={onCheckedChange}>
            الاسم
          </DropdownMenuCheckboxItem>
          <DropdownMenuCheckboxItem checked={false} onCheckedChange={onCheckedChange}>
            المدينة
          </DropdownMenuCheckboxItem>
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    openMenu('الأعمدة');

    // A menu holding checkbox items becomes a multi-selection menu, so its items report
    // `menuitemcheckbox` and carry their checked state.
    const name = await screen.findByRole('menuitemcheckbox', { name: 'الاسم' });
    const city = await screen.findByRole('menuitemcheckbox', { name: 'المدينة' });
    expect(name).toHaveAttribute('aria-checked', 'true');
    expect(city).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(city);
    await waitFor(() => expect(onCheckedChange).toHaveBeenCalledWith(true));

    // Still open: the columns menu is meant to take several toggles in a row.
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });
});
