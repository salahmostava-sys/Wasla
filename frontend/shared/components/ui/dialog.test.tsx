import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from './alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from './dialog';

/**
 * Two things are worth pinning here: the panel geometry (auto margins inside a scrolling
 * overlay, so tall dialogs scroll rather than clip), and the aria wiring — the title
 * names the dialog and the description describes it. If that wiring ever moves, dialogs
 * lose their accessible name silently — nothing throws, and only a screen reader notices.
 */

describe('Dialog geometry overrides', () => {
  it.each([
    ['Dialog', <DialogContent key="d" />],
    ['AlertDialog', <AlertDialogContent key="a" />],
  ])('%s centres its panel with auto margins', (_name, content) => {
    const isAlert = _name === 'AlertDialog';
    const { container } = render(
      isAlert ? <AlertDialog open>{content}</AlertDialog> : <Dialog open>{content}</Dialog>,
    );

    const panel = container.ownerDocument.querySelector('[role="dialog"]');
    expect(panel).not.toBeNull();

    // Auto margins centre the panel in the scrolling overlay without clipping tall ones.
    expect(panel).toHaveClass('m-auto');
    expect(panel).not.toHaveClass('sm:my-16');
  });
});

describe('Dialog accessibility wiring', () => {
  it('takes its name from the title and its description from the description', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>إدارة السجلات التجارية</DialogTitle>
            <DialogDescription>إضافة وتعديل وحذف السجلات</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    );

    const panel = screen.getByRole('dialog', { name: 'إدارة السجلات التجارية' });

    const describedBy = panel.getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy as string)).toHaveTextContent('إضافة وتعديل وحذف السجلات');
  });

  it('names an alert dialog from its title too', () => {
    render(
      <AlertDialog open>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>تأكيد الحذف</AlertDialogTitle>
            <AlertDialogDescription>لا يمكن التراجع</AlertDialogDescription>
          </AlertDialogHeader>
        </AlertDialogContent>
      </AlertDialog>,
    );

    expect(screen.getByRole('dialog', { name: 'تأكيد الحذف' })).toBeInTheDocument();
  });

  it('renders an asChild description as its child element, not a paragraph', () => {
    // One confirmation body is a <div> of paragraphs and a summary table, which is not
    // valid inside a <p>.
    render(
      <AlertDialog open>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>حذف القيد</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>هل أنت متأكد؟</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
        </AlertDialogContent>
      </AlertDialog>,
    );

    const panel = screen.getByRole('dialog', { name: 'حذف القيد' });
    const description = document.getElementById(panel.getAttribute('aria-describedby') as string);

    expect(description?.tagName).toBe('DIV');
    expect(description).toHaveClass('space-y-2');
  });
});
