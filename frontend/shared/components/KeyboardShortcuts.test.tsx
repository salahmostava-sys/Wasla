import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { ReactAriaRootProvider } from '@app/providers/ReactAriaProvider';
import { Dialog, DialogContent, DialogTitle } from '@shared/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@shared/components/ui/popover';
import { KeyboardShortcuts } from './KeyboardShortcuts';

function CurrentRoute() {
  return <output aria-label="Current route">{useLocation().pathname}</output>;
}

function renderShortcuts({ editor = 'input', dialog = false, popover = false }: { editor?: string; dialog?: boolean; popover?: boolean } = {}) {
  return render(
    <MemoryRouter initialEntries={['/employees']}>
      <LanguageProvider>
        <ReactAriaRootProvider>
          <KeyboardShortcuts />
          <CurrentRoute />
          {editor === 'textarea' ? <textarea aria-label="Employee draft" defaultValue="Unsaved notes" />
            : editor === 'contenteditable' ? <div aria-label="Employee draft" role="textbox" contentEditable suppressContentEditableWarning>Unsaved notes</div>
              : <input aria-label="Employee draft" defaultValue="Ahmad Al-Sayed" />}
          {popover && (
            <Popover open>
              <PopoverTrigger asChild><button type="button">Column filter</button></PopoverTrigger>
              <PopoverContent>Filter options</PopoverContent>
            </Popover>
          )}
          {dialog && (
            <Dialog open>
              <DialogContent>
                <DialogTitle>Review employee draft</DialogTitle>
                <button type="button">Keep editing</button>
              </DialogContent>
            </Dialog>
          )}
        </ReactAriaRootProvider>
      </LanguageProvider>
    </MemoryRouter>,
  );
}

describe('UX-02 keyboard shortcut editing protection', () => {
  it.each([
    { editor: 'input', key: 's', ctrlKey: true, metaKey: false },
    { editor: 'textarea', key: 'm', ctrlKey: true, metaKey: false },
    { editor: 'contenteditable', key: 'o', ctrlKey: false, metaKey: true },
  ])('keeps the current task when a navigation shortcut is pressed in $editor', (shortcut) => {
    renderShortcuts({ editor: shortcut.editor });
    const editor = screen.getByRole('textbox', { name: 'Employee draft' });
    editor.focus();

    fireEvent.keyDown(editor, shortcut);

    expect(screen.getByLabelText('Current route')).toHaveTextContent('/employees');
  });

  it('does not navigate away from an open dialog when its button has focus', () => {
    renderShortcuts({ dialog: true });
    const keepEditing = screen.getByRole('button', { name: 'Keep editing' });
    keepEditing.focus();

    fireEvent.keyDown(keepEditing, { key: 's', ctrlKey: true });

    expect(screen.getByLabelText('Current route')).toHaveTextContent('/employees');
    expect(screen.getByRole('dialog', { name: 'Review employee draft' })).toBeInTheDocument();
  });

  it('still supports route shortcuts outside an editor or dialog', () => {
    renderShortcuts();

    fireEvent.keyDown(document.body, { key: 'o', ctrlKey: true });

    expect(screen.getByLabelText('Current route')).toHaveTextContent('/orders');
  });

  it("swallows the app's combo inside a field so the browser's own Save dialog does not open", () => {
    renderShortcuts();
    const editor = screen.getByRole('textbox', { name: 'Employee draft' });
    editor.focus();

    const notCancelled = fireEvent.keyDown(editor, { key: 's', ctrlKey: true });

    expect(notCancelled).toBe(false);
    expect(screen.getByLabelText('Current route')).toHaveTextContent('/employees');
  });

  it('leaves combos the app does not own to the browser inside a field', () => {
    renderShortcuts();
    const editor = screen.getByRole('textbox', { name: 'Employee draft' });
    editor.focus();

    expect(fireEvent.keyDown(editor, { key: 'c', ctrlKey: true })).toBe(true);
  });

  it('keeps route shortcuts working while a popover, not a modal, is open', () => {
    renderShortcuts({ popover: true });

    fireEvent.keyDown(document.body, { key: 'o', ctrlKey: true });

    expect(screen.getByLabelText('Current route')).toHaveTextContent('/orders');
  });
});
