import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { Combobox, ComboboxOption } from './combobox';

const sampleOptions: ComboboxOption[] = [
  { value: 'apple', label: 'Apple' },
  { value: 'banana', label: 'Banana' },
  { value: 'cherry', label: 'Cherry' },
];

describe('Combobox Audit & Debugging Tests', () => {
  it('supports a label supplied by the containing form', () => {
    render(<><label htmlFor="vehicle-select">المركبة</label><Combobox id="vehicle-select" options={sampleOptions} /></>);
    expect(screen.getByRole('combobox', { name: 'المركبة' })).toBe(screen.getByLabelText('المركبة'));
  });
  it('associates a visible label with its input', () => {
    render(<Combobox options={sampleOptions} label="Assignee" />);
    expect(screen.getByRole('combobox', { name: 'Assignee' })).toBe(screen.getByLabelText('Assignee'));
  });
  it('renders a role="combobox" input that does NOT autofocus on mount', () => {
    render(<Combobox options={sampleOptions} placeholder="Search fruit..." />);
    const input = screen.getByRole('combobox');

    expect(input).toBeInTheDocument();
    expect(input).not.toHaveFocus();
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('typing in input opens role="listbox" popup and keeps aria-expanded & aria-controls in sync', () => {
    render(<Combobox options={sampleOptions} placeholder="Search fruit..." />);
    const input = screen.getByRole('combobox');

    fireEvent.change(input, { target: { value: 'ba' } });

    expect(input).toHaveAttribute('aria-expanded', 'true');
    const listboxId = input.getAttribute('aria-controls');
    expect(listboxId).toBeTruthy();

    const listbox = screen.getByRole('listbox');
    expect(listbox).toHaveAttribute('id', listboxId!);

    // Only 'Banana' should be listed
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent('Banana');
  });

  it('sets aria-activedescendant on input when arrow keys move active option', () => {
    render(<Combobox options={sampleOptions} placeholder="Search fruit..." />);
    const input = screen.getByRole('combobox');

    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'ArrowDown' });

    const activeOptionId = input.getAttribute('aria-activedescendant');
    expect(activeOptionId).toBeTruthy();

    const activeOption = document.getElementById(activeOptionId!);
    expect(activeOption).toBeInTheDocument();
    expect(activeOption).toHaveTextContent('Apple');
  });

  it('marks selected option with aria-selected="true" and renders checkmark', () => {
    render(<Combobox options={sampleOptions} value="banana" placeholder="Search fruit..." />);
    const input = screen.getByRole('combobox');

    fireEvent.focus(input);

    const bananaOpt = screen.getByRole('option', { name: 'Banana' });
    expect(bananaOpt).toHaveAttribute('aria-selected', 'true');
    expect(bananaOpt.querySelector('svg')).toBeInTheDocument();
  });

  it('Escape key closes the popup and clears aria-expanded', () => {
    render(<Combobox options={sampleOptions} placeholder="Search fruit..." />);
    const input = screen.getByRole('combobox');

    fireEvent.focus(input);
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input).toHaveAttribute('aria-expanded', 'false');
  });
});
