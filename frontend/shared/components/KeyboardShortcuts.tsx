import type React from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  ClipboardList,
  Banknote,
  Wrench,
  Settings,
  Search,
  Keyboard,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { useTl } from '@app/i18n/literals';

type Shortcut = {
  keys: string[];
  label: string;
  action: string;
  icon?: React.ReactNode;
  handler: () => void;
};

/** Ctrl/⌘ + key → route. */
const NAV_SHORTCUTS: Readonly<Record<string, string>> = {
  d: '/',
  e: '/employees',
  o: '/orders',
  s: '/salaries',
  m: '/maintenance',
  ',': '/settings',
};

const EDITABLE = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"]';

/** A modal (dialog, alert, sheet) is open. Popovers also carry role="dialog" but sit in a
 *  `[data-placement]` wrapper; they are transient and must not switch the shortcuts off. */
function modalIsOpen() {
  return [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')]
    .some((el) => !el.closest('[data-placement]'));
}

type ShortcutAction =
  | { type: 'toggleHelp' }
  | { type: 'closeHelp' }
  | { type: 'navigate'; route: string }
  /** The app's own combo pressed where it must not act: swallowed, so it does not
   *  fall through to the browser's Save / Bookmark / Open. */
  | { type: 'swallow' };

const isHelpKey = (e: globalThis.KeyboardEvent) => e.shiftKey && e.key === '?';
const isCtrlCombo = (e: globalThis.KeyboardEvent) => e.ctrlKey || e.metaKey;
const routeFor = (e: globalThis.KeyboardEvent) => (isCtrlCombo(e) ? NAV_SHORTCUTS[e.key.toLowerCase()] : undefined);

/** Typing in a field or working in a modal, where navigating would drop a draft. */
function isBusyTarget(e: globalThis.KeyboardEvent) {
  const target = e.target instanceof Element ? e.target : null;
  return Boolean(target?.closest(EDITABLE)) || modalIsOpen();
}

function shortcutWhileHelpOpen(e: globalThis.KeyboardEvent): ShortcutAction | null {
  if (isHelpKey(e)) return { type: 'toggleHelp' };
  return e.key === 'Escape' ? { type: 'closeHelp' } : null;
}

function shortcutWhileHelpClosed(e: globalThis.KeyboardEvent): ShortcutAction | null {
  const route = routeFor(e);
  if (isBusyTarget(e)) return route ? { type: 'swallow' } : null;
  if (isHelpKey(e)) return { type: 'toggleHelp' };
  return route ? { type: 'navigate', route } : null;
}

function applyShortcut(
  action: ShortcutAction,
  navigate: (route: string) => void,
  setOpen: Dispatch<SetStateAction<boolean>>,
) {
  if (action.type === 'navigate') navigate(action.route);
  else if (action.type === 'toggleHelp') setOpen((prev) => !prev);
  else if (action.type === 'closeHelp') setOpen(false);
}

/** يعرض صفاً واحداً لاختصار لوحة مفاتيح (الأيقونة، الوصف، ومفاتيحه). */
function ShortcutRow({ shortcut }: Readonly<{ shortcut: Shortcut }>) {
  return (
    <div className="flex items-center justify-between rounded-lg px-3 py-2 text-sm hover:bg-muted/60 transition-colors">
      <div className="flex items-center gap-2.5 text-foreground">
        <span className="text-muted-foreground">{shortcut.icon}</span>
        <span className="font-medium">{shortcut.label}</span>
        <span className="text-xs text-muted-foreground">— {shortcut.action}</span>
      </div>
      <kbd className="inline-flex items-center gap-0.5 rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-xs font-medium text-muted-foreground shadow-sm">
        {shortcut.keys.map((k, i) => (
          <span key={k}>
            {i > 0 && <span className="mx-0.5 opacity-40">+</span>}
            {k}
          </span>
        ))}
      </kbd>
    </div>
  );
}

/**
 * KeyboardShortcuts — نافذة اختصارات لوحة المفاتيح تفتح بـ Shift+?
 * تظهر قائمة بكل الاختصارات المتاحة للمستخدمين المتقدمين.
 */
export function KeyboardShortcuts() {
  const tl = useTl();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const shortcuts: Shortcut[] = [
    {
      keys: ['Shift', '?'],
      label: tl('فتح الاختصارات'),
      action: tl('نافذة المساعدة'),
      icon: <Search size={14} />,
      handler: () => setOpen(true),
    },
    {
      keys: ['Ctrl', 'K'],
      label: tl('بحث سريع'),
      action: tl('فتح شريط البحث'),
      icon: <Search size={14} />,
      handler: () => {
        setOpen(false);
        // Trigger focus on the global search input
        const el = document.querySelector<HTMLInputElement>('[placeholder*="Ctrl+K"]');
        el?.focus();
      },
    },
    {
      keys: ['Ctrl', 'D'],
      label: tl('الرئيسية'),
      action: tl('لوحة التحكم'),
      icon: <LayoutDashboard size={14} />,
      handler: () => { setOpen(false); navigate('/'); },
    },
    {
      keys: ['Ctrl', 'E'],
      label: tl('الموظفون'),
      action: tl('قائمة الموظفين'),
      icon: <Users size={14} />,
      handler: () => { setOpen(false); navigate('/employees'); },
    },
    {
      keys: ['Ctrl', 'O'],
      label: tl('الطلبات'),
      action: tl('إدارة الطلبات'),
      icon: <ClipboardList size={14} />,
      handler: () => { setOpen(false); navigate('/orders'); },
    },
    {
      keys: ['Ctrl', 'S'],
      label: tl('الرواتب'),
      action: tl('كشف الرواتب'),
      icon: <Banknote size={14} />,
      handler: () => { setOpen(false); navigate('/salaries'); },
    },
    {
      keys: ['Ctrl', 'M'],
      label: tl('الصيانة'),
      action: tl('الصيانة والمخزون'),
      icon: <Wrench size={14} />,
      handler: () => { setOpen(false); navigate('/maintenance'); },
    },
    {
      keys: ['Ctrl', ','],
      label: tl('الإعدادات'),
      action: tl('إعدادات النظام'),
      icon: <Settings size={14} />,
      handler: () => { setOpen(false); navigate('/settings'); },
    },
    {
      keys: ['Esc'],
      label: tl('رجوع / إغلاق'),
      action: tl('إلغاء العملية الحالية'),
      handler: () => setOpen(false),
    },
  ];

  const handleKeyDown = useCallback((e: globalThis.KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing) return;
    const action = open ? shortcutWhileHelpOpen(e) : shortcutWhileHelpClosed(e);
    if (!action) return;
    e.preventDefault();
    applyShortcut(action, navigate, setOpen);
  }, [open, navigate]);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-bold">
            <Keyboard size={18} aria-hidden />{' '}{tl('اختصارات لوحة المفاتيح')}
          </DialogTitle>
        </DialogHeader>

        <div className="mt-2 max-h-[50vh] overflow-y-auto">
          {/* Navigation section */}
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {tl('التنقل')}
          </h4>
          <div className="mb-4 space-y-1">
            {shortcuts.slice(2, 8).map((s) => (
              <ShortcutRow key={s.keys.join('+')} shortcut={s} />
            ))}
          </div>

          {/* Utility section */}
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {tl('أدوات')}
          </h4>
          <div className="space-y-1">
            {shortcuts.filter(s => s.keys.includes('K') || s.keys.includes('?') || s.keys.includes('Esc')).map((s) => (
              <ShortcutRow key={s.keys.join('+')} shortcut={s} />
            ))}
          </div>
        </div>

        <p className="mt-3 text-center text-xs text-muted-foreground/60">
          {tl('اضغط Shift + ? في أي وقت لعرض هذه النافذة')}
        </p>
      </DialogContent>
    </Dialog>
  );
}
