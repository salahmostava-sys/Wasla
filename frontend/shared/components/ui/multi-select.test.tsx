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

/**
 * The additions that made MultiSelect usable as a real filter. Each exists because
 * the hand-rolled VehicleDropdown it replaces had the behaviour and the component
 * did not — without these, adopting it would have been a downgrade.
 */
describe('MultiSelect — filter affordances', () => {
  const plates: SelectOption[] = [
    { value: 'v1', label: 'A B C 1234', description: '12 operations' },
    { value: 'v2', label: 'D E F 5678', description: '3 operations' },
    { value: 'v3', label: 'G H I 9012', disabled: true },
  ];

  it('states the count instead of listing a chip per selection past maxChips', () => {
    const { rerender } = render(
      <MultiSelect
        options={plates}
        value={['v1']}
        onChange={vi.fn()}
        maxChips={1}
        summary={(n, total) => `${n} of ${total}`}
      />
    );
    // At the limit the chips still render — the summary is for when they stop being useful.
    expect(screen.getByText('A B C 1234')).toBeInTheDocument();
    expect(screen.queryByText('1 of 3')).not.toBeInTheDocument();

    rerender(
      <MultiSelect
        options={plates}
        value={['v1', 'v2']}
        onChange={vi.fn()}
        maxChips={1}
        summary={(n, total) => `${n} of ${total}`}
      />
    );
    expect(screen.getByText('2 of 3')).toBeInTheDocument();
    expect(screen.queryByText('A B C 1234')).not.toBeInTheDocument();
  });

  it('leaves the chips alone when only one of maxChips/summary is given', () => {
    render(<MultiSelect options={plates} value={['v1', 'v2']} onChange={vi.fn()} maxChips={1} />);
    expect(screen.getByText('A B C 1234')).toBeInTheDocument();
  });

  it('select-all covers every enabled option, not just the ones matching the search', () => {
    const onChange = vi.fn();
    render(
      <MultiSelect
        options={plates}
        value={[]}
        onChange={onChange}
        bulkActions={{ selectAll: 'Select all', clear: 'Clear' }}
      />
    );
    fireEvent.click(screen.getByLabelText('Multi-select trigger'));
    fireEvent.change(screen.getByPlaceholderText('Search options...'), { target: { value: 'A B C' } });
    fireEvent.click(screen.getByText('Select all'));

    // v3 is disabled and stays out; v2 is filtered from view but still selected.
    expect(onChange).toHaveBeenCalledWith(['v1', 'v2']);
  });

  it('clear empties the selection', () => {
    const onChange = vi.fn();
    render(
      <MultiSelect
        options={plates}
        value={['v1', 'v2']}
        onChange={onChange}
        bulkActions={{ selectAll: 'Select all', clear: 'Clear' }}
      />
    );
    fireEvent.click(screen.getByLabelText('Multi-select trigger'));
    fireEvent.click(screen.getByText('Clear'));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it('shows each option description, so a row keeps the detail it had before', () => {
    render(<MultiSelect options={plates} value={[]} onChange={vi.fn()} />);
    fireEvent.click(screen.getByLabelText('Multi-select trigger'));
    expect(screen.getByText('12 operations')).toBeInTheDocument();
    expect(screen.getByText('3 operations')).toBeInTheDocument();
  });

  it('renders localized search and empty strings when supplied', () => {
    render(
      <MultiSelect
        options={plates}
        value={[]}
        onChange={vi.fn()}
        searchPlaceholder="ابحث عن رقم لوحة…"
        emptyText="لا توجد نتائج"
      />
    );
    fireEvent.click(screen.getByLabelText('Multi-select trigger'));
    const search = screen.getByPlaceholderText('ابحث عن رقم لوحة…');
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(screen.getByText('لا توجد نتائج')).toBeInTheDocument();
  });
});

