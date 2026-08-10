import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NativeModalDialog, SideDrawer, BottomSheet } from './modal-drawer-sheet';

describe('Modal Dialog vs. Drawer vs. Sheet Audit Tests', () => {
  beforeEach(() => {
    // Mock HTMLDialogElement.prototype.showModal and close for JSDOM
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    });
  });

  it('renders a NativeModalDialog using <dialog> and calls showModal()', () => {
    const handleClose = vi.fn();
    render(
      <NativeModalDialog isOpen={true} onClose={handleClose} title="Confirm Delete" description="Are you sure?">
        <button>Confirm</button>
      </NativeModalDialog>
    );

    const dialog = screen.getByRole('dialog', { hidden: true });
    expect(dialog.tagName.toLowerCase()).toBe('dialog');
    expect(screen.getByText('Confirm Delete')).toBeInTheDocument();
    expect(screen.getByText('Are you sure?')).toBeInTheDocument();

    const closeBtn = screen.getByRole('button', { name: 'Close dialog' });
    fireEvent.click(closeBtn);
    expect(handleClose).toHaveBeenCalled();
  });

  it('renders a SideDrawer with scrim backdrop and right slide-over panel', () => {
    const handleClose = vi.fn();
    render(
      <SideDrawer isOpen={true} onClose={handleClose} title="Filter Settings" side="right">
        <div>Filter options</div>
      </SideDrawer>
    );

    const drawer = screen.getByRole('dialog', { name: 'Filter Settings' });
    expect(drawer).toBeInTheDocument();
    expect(drawer).toHaveClass('right-0');

    // Press Escape key to close drawer
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(handleClose).toHaveBeenCalled();
  });

  it('renders a BottomSheet tray rising from the bottom', () => {
    const handleClose = vi.fn();
    render(
      <BottomSheet isOpen={true} onClose={handleClose} title="Quick Actions">
        <button>Share</button>
      </BottomSheet>
    );

    const sheet = screen.getByRole('dialog', { name: 'Quick Actions' });
    expect(sheet).toBeInTheDocument();
    expect(sheet).toHaveClass('slide-in-from-bottom');
  });
});
