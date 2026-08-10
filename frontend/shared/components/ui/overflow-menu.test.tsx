import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { OverflowMenu, HamburgerButton, CommandButton, MenuItem } from './overflow-menu';

const sampleItems: MenuItem[] = [
  { id: 'edit', label: 'Edit' },
  { id: 'duplicate', label: 'Duplicate' },
  { id: 'delete', label: 'Delete', destructive: true },
];

describe('Three Dots & Overflow Menu Audit Tests', () => {
  it('renders OverflowMenu with button[aria-haspopup="menu"] and toggles role="menu" popup', () => {
    const handleEdit = vi.fn();
    sampleItems[0].onClick = handleEdit;

    render(<OverflowMenu items={sampleItems} variant="kebab" label="Options" />);

    const button = screen.getByRole('button', { name: 'Options' });
    expect(button).toHaveAttribute('aria-haspopup', 'menu');
    expect(button).toHaveAttribute('aria-expanded', 'false');

    // Click to open menu
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');

    const menu = screen.getByRole('menu');
    expect(menu).toBeInTheDocument();

    const editItem = screen.getByRole('menuitem', { name: 'Edit' });
    fireEvent.click(editItem);

    expect(handleEdit).toHaveBeenCalled();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('renders HamburgerButton with button[aria-controls="main-nav-drawer"]', () => {
    const handleToggle = vi.fn();
    render(<HamburgerButton targetDrawerId="main-nav-drawer" isOpen={false} onToggle={handleToggle} />);

    const button = screen.getByRole('button', { name: 'Open main navigation menu' });
    expect(button).toHaveAttribute('aria-controls', 'main-nav-drawer');
    expect(button).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(button);
    expect(handleToggle).toHaveBeenCalled();
  });

  it('renders CommandButton with ellipsis ("Open…") indicating command requires more input', () => {
    render(<CommandButton requiresInput={true}>Save as</CommandButton>);
    const button = screen.getByRole('button');

    expect(button).toHaveTextContent('Save as…');
  });
});
