import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MultiSelect, TransferList, SelectOption } from './multi-select';

const sampleOptions: SelectOption[] = [
  { value: 'react', label: 'React.js' },
  { value: 'vue', label: 'Vue.js' },
  { value: 'angular', label: 'Angular' },
  { value: 'svelte', label: 'Svelte' },
];

describe('MultiSelect & TransferList Audit & Debugging Tests', () => {
  it('rule 1: popup stays OPEN after selecting an option in multi-select mode', () => {
    const handleChange = vi.fn();
    render(<MultiSelect options={sampleOptions} value={[]} onChange={handleChange} />);

    // Open dropdown
    const trigger = screen.getByRole('button', { name: 'Multi-select trigger' });
    fireEvent.click(trigger);

    expect(screen.getByRole('listbox')).toBeInTheDocument();

    // Click an option
    const option = screen.getByText('React.js');
    fireEvent.click(option);

    expect(handleChange).toHaveBeenCalledWith(['react']);
    // Verify popup is STILL open
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('rule 2: compares selection by primitive string values to avoid object identity loss', () => {
    render(<MultiSelect options={sampleOptions} value={['react', 'svelte']} onChange={() => {}} />);

    const trigger = screen.getByRole('button', { name: 'Multi-select trigger' });
    fireEvent.click(trigger);

    const options = screen.getAllByRole('option');
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    expect(options[1]).toHaveAttribute('aria-selected', 'false');
    expect(options[3]).toHaveAttribute('aria-selected', 'true');
  });

  it('rule 3: trigger count badge derives directly from selected values array length', () => {
    render(<MultiSelect options={sampleOptions} value={['react', 'vue', 'angular']} onChange={() => {}} />);

    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('React.js')).toBeInTheDocument();
    expect(screen.getByText('Vue.js')).toBeInTheDocument();
    expect(screen.getByText('Angular')).toBeInTheDocument();
  });

  it('rule 4: drawn checkmark icon and aria-selected state never drift apart', () => {
    render(<MultiSelect options={sampleOptions} value={['vue']} onChange={() => {}} />);

    const trigger = screen.getByRole('button', { name: 'Multi-select trigger' });
    fireEvent.click(trigger);

    const vueOption = screen.getByRole('option', { name: /Vue.js/ });
    expect(vueOption).toHaveAttribute('aria-selected', 'true');
    expect(vueOption.querySelector('svg')).toBeInTheDocument();

    const reactOption = screen.getByRole('option', { name: /React.js/ });
    expect(reactOption).toHaveAttribute('aria-selected', 'false');
    expect(reactOption.querySelector('svg')).not.toBeInTheDocument();
  });

  it('rule 5: filtering the list hides unmatched options without dropping already selected values', () => {
    const handleChange = vi.fn();
    render(<MultiSelect options={sampleOptions} value={['react']} onChange={handleChange} />);

    const trigger = screen.getByRole('button', { name: 'Multi-select trigger' });
    fireEvent.click(trigger);

    const searchInput = screen.getByPlaceholderText('Search options...');
    fireEvent.change(searchInput, { target: { value: 'vue' } });

    // Vue option is shown, React option is hidden from listbox
    expect(screen.getByRole('option', { name: /Vue.js/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /React.js/ })).not.toBeInTheDocument();

    // But React token chip remains visible in trigger!
    expect(screen.getByText('React.js')).toBeInTheDocument();
  });

  it('rule 6: chip remove button removes only that single value without toggling popup open state', () => {
    const handleChange = vi.fn();
    render(<MultiSelect options={sampleOptions} value={['react', 'vue']} onChange={handleChange} />);

    const removeReactBtn = screen.getByRole('button', { name: 'Remove React.js' });
    fireEvent.click(removeReactBtn);

    expect(handleChange).toHaveBeenCalledWith(['vue']);
    // Verify popup remains closed
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('rule 7: transfer list move buttons stay disabled when no eligible item is checked', () => {
    const handleChange = vi.fn();
    render(
      <TransferList
        dataSource={sampleOptions}
        targetKeys={['react']}
        onChange={handleChange}
        titles={['Available', 'Selected']}
      />
    );

    const moveRightBtn = screen.getByRole('button', { name: 'Move selected items right' });
    const moveLeftBtn = screen.getByRole('button', { name: 'Move selected items left' });

    // Nothing checked initially -> both move buttons disabled
    expect(moveRightBtn).toBeDisabled();
    expect(moveLeftBtn).toBeDisabled();

    // Check an item in Available pane (e.g. Vue.js)
    const vueCheckbox = screen.getByText('Vue.js');
    fireEvent.click(vueCheckbox);

    // Right move button should now be ENABLED
    expect(moveRightBtn).not.toBeDisabled();
    expect(moveLeftBtn).toBeDisabled();

    // Click move right
    fireEvent.click(moveRightBtn);
    expect(handleChange).toHaveBeenCalledWith(['react', 'vue']);
  });
});
