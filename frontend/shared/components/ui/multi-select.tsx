import * as React from "react";
import { Check, ChevronDown, X, Search, ChevronRight, ChevronLeft } from "lucide-react";
import { cn } from "@shared/lib/utils";

// ─── Types & Interfaces ──────────────────────────────────────────────────────

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  /** Secondary text shown at the end of the row — a count, a status, a hint. */
  description?: string;
}

// ─── MultiSelect Component ───────────────────────────────────────────────────

export interface MultiSelectProps {
  options: SelectOption[];
  value: string[];
  onChange: (newValue: string[]) => void;
  placeholder?: string;
  label?: string;
  searchable?: boolean;
  disabled?: boolean;
  className?: string;
  /**
   * Beyond this many selections the chips give way to `summary`. A filter whose
   * default state is "everything selected" would otherwise render one chip per
   * option and bury the control it belongs to.
   */
  maxChips?: number;
  /** Localized replacement for the chips once `maxChips` is exceeded. */
  summary?: (selectedCount: number, total: number) => string;
  /** Adds select-all / clear actions to the dropdown. Both strings are localized by the caller. */
  bulkActions?: { selectAll: string; clear: string };
  /** Monospace labels, for plate numbers and IDs that should align vertically. */
  monoLabels?: boolean;
  searchPlaceholder?: string;
  emptyText?: string;
}

type MultiSelectTriggerProps = Pick<MultiSelectProps, 'label' | 'disabled' | 'placeholder'> & {
  controlId: string;
  fieldName: string;
  listboxId: string;
  isOpen: boolean;
  triggerRef: React.RefObject<HTMLButtonElement>;
  selectedOptions: SelectOption[];
  summaryText: string | undefined;
  onToggle: () => void;
  removeToken: (value: string, event: React.MouseEvent) => void;
};

type MultiSelectPopupProps = Pick<MultiSelectProps, 'searchable' | 'searchPlaceholder' | 'bulkActions' | 'monoLabels' | 'emptyText'> & {
  controlId: string;
  fieldName: string;
  listboxId: string;
  activeDescendant: string | undefined;
  searchInputRef: React.RefObject<HTMLInputElement>;
  listboxRef: React.RefObject<HTMLDivElement>;
  searchQuery: string;
  onQueryChange: (query: string) => void;
  selectAll: (event: React.SyntheticEvent) => void;
  clearAll: (event: React.SyntheticEvent) => void;
  filteredOptions: SelectOption[];
  selectedValueSet: Set<string>;
  focusedIndex: number;
  setFocusedIndex: (index: number) => void;
  toggleOption: (value: string, event?: React.SyntheticEvent) => void;
};

function selectionSummary(count: number, total: number, maxChips: number | undefined, summary: MultiSelectProps['summary']): string | undefined {
  if (summary === undefined) return undefined;
  if (maxChips === undefined) return undefined;
  if (count > maxChips) return summary(count, total);
  return undefined;
}

function MultiSelectLabel({ label, controlId }: Readonly<{ label: string | undefined; controlId: string }>) {
  if (!label) return null;
  return <label id={`${controlId}-label`} htmlFor={controlId} className="block text-xs font-semibold mb-1.5 text-foreground">{label}</label>;
}

function MultiSelectTokens({ selectedOptions, summaryText, placeholder, disabled, removeToken }: Readonly<Pick<MultiSelectTriggerProps, 'selectedOptions' | 'summaryText' | 'placeholder' | 'disabled' | 'removeToken'>>) {
  return (
    <div className="pointer-events-none relative flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
      {summaryText !== undefined ? (
        <span className="truncate text-sm font-medium text-foreground">
          {summaryText}
        </span>
      ) : selectedOptions.length > 0 ? (
        selectedOptions.map((opt) => (
          <span
            key={opt.value}
            className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary border border-primary/20 animate-in fade-in-50"
          >
            <span className="truncate max-w-[120px]">{opt.label}</span>
            <button
              type="button"
              aria-label={`Remove ${opt.label}`}
              disabled={disabled}
              onClick={(e) => removeToken(opt.value, e)}
              className="pointer-events-auto rounded hover:bg-primary/20 p-0.5 transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary disabled:pointer-events-none"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))
      ) : (
        <span className="text-muted-foreground text-sm">{placeholder}</span>
      )}
    </div>
  );
}

function MultiSelectTriggerButton({ controlId, fieldName, label, listboxId, isOpen, disabled, triggerRef, onToggle }: Readonly<Pick<MultiSelectTriggerProps, 'controlId' | 'fieldName' | 'label' | 'listboxId' | 'isOpen' | 'disabled' | 'triggerRef' | 'onToggle'>>) {
  const accessibleName = label ? { 'aria-labelledby': `${controlId}-label` } : { 'aria-label': fieldName };
  return <button ref={triggerRef} id={controlId} type="button" disabled={disabled} {...accessibleName} aria-haspopup="listbox" aria-controls={isOpen ? listboxId : undefined} aria-expanded={isOpen && !disabled} onClick={onToggle} className="absolute inset-0 rounded-xl focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/30 disabled:cursor-not-allowed" />;
}

function MultiSelectTrigger(props: Readonly<MultiSelectTriggerProps>) {
  const { isOpen, disabled, selectedOptions } = props;
  return (
    <div
      className={cn(
        "relative flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-input bg-background px-3 py-2 text-foreground transition-[border-color,background-color,box-shadow] duration-200 shadow-sm hover:border-primary/50",
        isOpen && "border-primary ring-2 ring-primary/20",
        disabled && "opacity-50 cursor-not-allowed bg-muted/30"
      )}
    >
      <MultiSelectTriggerButton {...props} />
      <MultiSelectTokens {...props} />

      <div className="pointer-events-none relative flex items-center gap-2 shrink-0 text-muted-foreground" aria-hidden="true">
        {selectedOptions.length > 0 && (
          <span className="rounded-full bg-primary text-primary-foreground px-2 py-0.5 text-xs font-bold">
            {selectedOptions.length}
          </span>
        )}
        <ChevronDown className={cn("h-4 w-4 transition-transform duration-200", isOpen && "rotate-180")} />
      </div>
    </div>
  );
}

const OPTION_PRESENTATION = {
  selected: { row: 'bg-primary/10 text-primary font-semibold', mark: 'border-primary bg-primary text-primary-foreground' },
  unselected: { row: 'hover:bg-accent hover:text-accent-foreground text-foreground', mark: 'border-input bg-background' },
};

function MultiSelectOptionLabel({ option, monoLabels }: Readonly<{ option: SelectOption; monoLabels: boolean | undefined }>) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <span className={cn('truncate', monoLabels && 'font-mono')}>{option.label}</span>
      {option.description && <span className="shrink-0 text-xs font-normal text-muted-foreground">{option.description}</span>}
    </span>
  );
}

function MultiSelectOption({ option, index, isSelected, isFocused, monoLabels, controlId, toggleOption, setFocusedIndex }: Readonly<Pick<MultiSelectPopupProps, 'monoLabels' | 'controlId' | 'toggleOption' | 'setFocusedIndex'> & { option: SelectOption; index: number; isSelected: boolean; isFocused: boolean }>) {
  const presentation = isSelected ? OPTION_PRESENTATION.selected : OPTION_PRESENTATION.unselected;
  return (
    <div
      id={`${controlId}-option-${index}`}
      role="option"
      aria-selected={isSelected}
      aria-disabled={option.disabled}
      onClick={event => !option.disabled && toggleOption(option.value, event)}
      onMouseEnter={() => setFocusedIndex(index)}
      className={cn(
        'flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium cursor-pointer transition-colors select-none',
        presentation.row,
        isFocused && 'bg-accent/80 text-accent-foreground',
        option.disabled && 'opacity-40 cursor-not-allowed',
      )}
    >
      <MultiSelectOptionLabel option={option} monoLabels={monoLabels} />
      <div className={cn('ms-2 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors', presentation.mark)}>
        {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
      </div>
    </div>
  );
}

function MultiSelectListbox({ searchable, monoLabels, emptyText, listboxRef, listboxId, fieldName, activeDescendant, filteredOptions, selectedValueSet, focusedIndex, controlId, toggleOption, setFocusedIndex }: Readonly<Pick<MultiSelectPopupProps, 'searchable' | 'monoLabels' | 'emptyText' | 'listboxRef' | 'listboxId' | 'fieldName' | 'activeDescendant' | 'filteredOptions' | 'selectedValueSet' | 'focusedIndex' | 'controlId' | 'toggleOption' | 'setFocusedIndex'>>) {
  return (
    <div ref={listboxRef} id={listboxId} role="listbox" aria-label={fieldName} aria-multiselectable="true" tabIndex={searchable ? -1 : 0} aria-activedescendant={searchable ? undefined : activeDescendant} className="max-h-48 overflow-y-auto p-1 space-y-0.5 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-primary">
      {filteredOptions.length > 0 ? (
        filteredOptions.map((option, index) => <MultiSelectOption key={option.value} option={option} index={index} isSelected={selectedValueSet.has(option.value)} isFocused={index === focusedIndex} monoLabels={monoLabels} controlId={controlId} toggleOption={toggleOption} setFocusedIndex={setFocusedIndex} />)
      ) : (
        <div className="p-3 text-center text-xs text-muted-foreground">{emptyText}</div>
      )}
    </div>
  );
}

function MultiSelectPopup(props: Readonly<MultiSelectPopupProps>) {
  const { searchable, searchPlaceholder, searchInputRef, listboxId, activeDescendant, searchQuery, onQueryChange, bulkActions, selectAll, clearAll } = props;
  return (
    <div
      className="absolute z-50 mt-1.5 max-h-60 w-full overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg animate-in fade-in-50 zoom-in-95"
    >
      {searchable && (
        <div className="p-2 border-b border-border/60 bg-muted/20">
          <div className="relative flex items-center">
            <Search className="absolute start-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <input
              ref={searchInputRef}
              type="text"
              role="combobox"
              aria-label={searchPlaceholder}
              aria-expanded="true"
              aria-autocomplete="list"
              aria-controls={listboxId}
              aria-activedescendant={activeDescendant}
              placeholder={searchPlaceholder}
              value={searchQuery}
              onChange={(e) => onQueryChange(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              className="w-full rounded-lg border border-input bg-background ps-8 pe-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
            />
          </div>
        </div>
      )}

      {bulkActions && (
        <div className="flex gap-1 border-b border-border/40 px-2 py-1.5">
          <button
            type="button"
            onClick={selectAll}
            className="flex-1 rounded-lg py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted/60"
          >
            {bulkActions.selectAll}
          </button>
          <button
            type="button"
            onClick={clearAll}
            className="flex-1 rounded-lg py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted/60"
          >
            {bulkActions.clear}
          </button>
        </div>
      )}

      <MultiSelectListbox {...props} />
    </div>
  );
}

export function MultiSelect({
  options,
  value = [],
  onChange,
  placeholder = "Select options...",
  label,
  searchable = true,
  disabled = false,
  className,
  maxChips,
  summary,
  bulkActions,
  monoLabels = false,
  searchPlaceholder = "Search options...",
  emptyText = "No matching options found",
}: Readonly<MultiSelectProps>) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [focusedIndex, setFocusedIndex] = React.useState<number>(-1);

  const containerRef = React.useRef<HTMLDivElement>(null);
  const searchInputRef = React.useRef<HTMLInputElement>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const listboxRef = React.useRef<HTMLDivElement>(null);
  const controlId = React.useId();
  const listboxId = `${controlId}-options`;
  const fieldName = label || placeholder;

  // Single source of truth for selected values (primitive string matching to avoid object identity bugs)
  const selectedValueSet = React.useMemo(() => new Set(value), [value]);

  // Filter options for dropdown while KEEPING already selected values intact in state
  const filteredOptions = React.useMemo(() => {
    if (!searchQuery.trim()) return options;
    const q = searchQuery.toLowerCase().trim();
    return options.filter((opt) => opt.label.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q));
  }, [options, searchQuery]);
  const activeDescendant = filteredOptions[focusedIndex] ? `${controlId}-option-${focusedIndex}` : undefined;

  // Selected options objects derived for rendering chips
  const selectedOptions = React.useMemo(() => {
    return options.filter((opt) => selectedValueSet.has(opt.value));
  }, [options, selectedValueSet]);

  // Close on outside click
  React.useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  // Focus search input when opening
  React.useEffect(() => {
    if (!isOpen) return;
    (searchable ? searchInputRef.current : listboxRef.current)?.focus();
  }, [isOpen, searchable]);

  // Toggle single option selection without closing popup
  const toggleOption = (optionValue: string, e?: React.SyntheticEvent) => {
    if (disabled) return;
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }

    if (selectedValueSet.has(optionValue)) {
      onChange(value.filter((v) => v !== optionValue));
    } else {
      onChange([...value, optionValue]);
    }
    // KEEP POPUP OPEN after selecting/unselecting
  };

  // Remove single token chip without opening/closing or stealing main focus
  const removeToken = (optionValue: string, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    onChange(value.filter((v) => v !== optionValue));
  };

  /**
   * Select-all covers every enabled option, not just the ones surviving the current
   * search. "Select all" that quietly means "select all seven of the forty you can
   * currently see" is the kind of control people undo rather than trust.
   */
  const selectAll = (e: React.SyntheticEvent) => {
    if (disabled) return;
    e.stopPropagation();
    e.preventDefault();
    onChange(options.filter((opt) => !opt.disabled).map((opt) => opt.value));
  };

  const clearAll = (e: React.SyntheticEvent) => {
    if (disabled) return;
    e.stopPropagation();
    e.preventDefault();
    onChange([]);
  };

  // Past the chip limit the trigger states the count instead of listing it.
  const summaryText = selectionSummary(selectedOptions.length, options.length, maxChips, summary);

  const moveOptionFocus = (key: 'ArrowDown' | 'ArrowUp') => {
    setIsOpen(true);
    const enabled = filteredOptions.flatMap((option, index) => option.disabled ? [] : [index]);
    const current = enabled.indexOf(focusedIndex);
    const next = key === 'ArrowDown' ? current + 1 : current < 0 ? enabled.length - 1 : current - 1;
    setFocusedIndex(enabled.length ? enabled[(next + enabled.length) % enabled.length] : -1);
  };

  const selectFocusedOption = () => {
    const option = filteredOptions[focusedIndex];
    if (option && !option.disabled) toggleOption(option.value);
  };

  const closeOnEscape = (e: React.KeyboardEvent): boolean => {
    if (!isOpen || e.key !== 'Escape') return false;
    e.preventDefault();
    setIsOpen(false);
    triggerRef.current?.focus();
    return true;
  };

  const activateControl = (e: React.KeyboardEvent) => {
    if (e.key === ' ' && e.target === searchInputRef.current) return;
    e.preventDefault();
    if (e.target === triggerRef.current) {
      setFocusedIndex(-1);
      setIsOpen(prev => !prev);
    } else {
      selectFocusedOption();
    }
  };

  const handleControlKey = (e: React.KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        e.preventDefault();
        moveOptionFocus(e.key);
        break;
      case 'Enter':
      case ' ':
        activateControl(e);
        break;
      default:
        break;
    }
  };

  // Editing text and activating sibling buttons must keep their native keys.
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled || e.nativeEvent.isComposing) return;
    if (closeOnEscape(e)) return;
    const controls: EventTarget[] = [searchInputRef.current, triggerRef.current, listboxRef.current].filter(control => control !== null);
    if (!controls.includes(e.target)) return;
    handleControlKey(e);
  };

  return (
    <div ref={containerRef} className={cn("relative w-full font-sans text-sm", className)} onKeyDown={handleKeyDown}>
      <MultiSelectLabel label={label} controlId={controlId} />

      {/* Main Trigger displaying selected count badge & chips */}
      <MultiSelectTrigger controlId={controlId} fieldName={fieldName} label={label} listboxId={listboxId} isOpen={isOpen} disabled={disabled} placeholder={placeholder} triggerRef={triggerRef} selectedOptions={selectedOptions} summaryText={summaryText} onToggle={() => { setFocusedIndex(-1); setIsOpen(prev => !prev); }} removeToken={removeToken} />

      {/* Listbox Dropdown Popup */}
      {isOpen && !disabled && (
        <MultiSelectPopup searchable={searchable} searchPlaceholder={searchPlaceholder} bulkActions={bulkActions} monoLabels={monoLabels} emptyText={emptyText} controlId={controlId} fieldName={fieldName} listboxId={listboxId} activeDescendant={activeDescendant} searchInputRef={searchInputRef} listboxRef={listboxRef} searchQuery={searchQuery} onQueryChange={query => { setSearchQuery(query); setFocusedIndex(-1); }} selectAll={selectAll} clearAll={clearAll} filteredOptions={filteredOptions} selectedValueSet={selectedValueSet} focusedIndex={focusedIndex} setFocusedIndex={setFocusedIndex} toggleOption={toggleOption} />
      )}
    </div>
  );
}

// ─── Two-Pane TransferList Component (Ant Transfer Style) ────────────────────

export interface TransferListProps {
  dataSource: SelectOption[];
  targetKeys: string[];
  onChange: (nextTargetKeys: string[]) => void;
  titles?: [string, string];
  className?: string;
}

export function TransferList({
  dataSource,
  targetKeys = [],
  onChange,
  titles = ["Available", "Selected"],
  className,
}: Readonly<TransferListProps>) {
  const [checkedKeys, setCheckedKeys] = React.useState<string[]>([]);

  const targetKeySet = React.useMemo(() => new Set(targetKeys), [targetKeys]);
  const checkedKeySet = React.useMemo(() => new Set(checkedKeys), [checkedKeys]);

  // Separate available (Left) and selected (Right) items
  const availableItems = React.useMemo(() => dataSource.filter((item) => !targetKeySet.has(item.value)), [dataSource, targetKeySet]);
  const selectedItems = React.useMemo(() => dataSource.filter((item) => targetKeySet.has(item.value)), [dataSource, targetKeySet]);

  // Checked keys in Available (Left) and Selected (Right) panes
  const checkedAvailableKeys = React.useMemo(() => availableItems.filter((i) => checkedKeySet.has(i.value)).map((i) => i.value), [availableItems, checkedKeySet]);
  const checkedSelectedKeys = React.useMemo(() => selectedItems.filter((i) => checkedKeySet.has(i.value)).map((i) => i.value), [selectedItems, checkedKeySet]);

  const toggleCheck = (value: string) => {
    if (checkedKeySet.has(value)) {
      setCheckedKeys(checkedKeys.filter((k) => k !== value));
    } else {
      setCheckedKeys([...checkedKeys, value]);
    }
  };

  // Move checked items from Available -> Selected
  const moveRight = () => {
    if (checkedAvailableKeys.length === 0) return;
    const nextTargets = Array.from(new Set([...targetKeys, ...checkedAvailableKeys]));
    onChange(nextTargets);
    setCheckedKeys(checkedKeys.filter((k) => !checkedAvailableKeys.includes(k)));
  };

  // Move checked items from Selected -> Available
  const moveLeft = () => {
    if (checkedSelectedKeys.length === 0) return;
    const checkedSet = new Set(checkedSelectedKeys);
    const nextTargets = targetKeys.filter((key) => !checkedSet.has(key));
    onChange(nextTargets);
    setCheckedKeys(checkedKeys.filter((k) => !checkedSelectedKeys.includes(k)));
  };

  const isMoveRightDisabled = checkedAvailableKeys.length === 0;
  const isMoveLeftDisabled = checkedSelectedKeys.length === 0;

  return (
    <div className={cn("flex flex-col sm:flex-row items-center gap-4 w-full font-sans text-sm", className)}>
      {/* Pane 1: Available */}
      <div className="flex flex-col flex-1 w-full rounded-xl border border-border bg-card shadow-sm overflow-hidden min-h-[220px]">
        <div className="flex items-center justify-between border-b border-border bg-muted/30 px-3 py-2 text-xs font-bold text-foreground">
          <span>{titles[0]}</span>
          <span className="text-muted-foreground">{checkedAvailableKeys.length}/{availableItems.length}</span>
        </div>
        <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
          {availableItems.length > 0 ? (
            availableItems.map((item) => {
              const isChecked = checkedKeySet.has(item.value);
              return (
                <div
                  key={item.value}
                  onClick={() => toggleCheck(item.value)}
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors select-none",
                    isChecked ? "bg-primary/10 text-primary font-semibold" : "hover:bg-accent hover:text-accent-foreground text-foreground"
                  )}
                >
                  <input type="checkbox" checked={isChecked} onChange={() => {}} className="rounded border-input text-primary focus:ring-primary h-3.5 w-3.5" />
                  <span className="truncate">{item.label}</span>
                </div>
              );
            })
          ) : (
            <div className="p-4 text-center text-xs text-muted-foreground">No available items</div>
          )}
        </div>
      </div>

      {/* Middle Action Move Buttons */}
      <div className="flex sm:flex-col items-center justify-center gap-2 shrink-0">
        <button
          type="button"
          aria-label="Move selected items right"
          disabled={isMoveRightDisabled}
          onClick={moveRight}
          className={cn(
            "flex h-8 w-8 pointer-coarse:min-h-11 pointer-coarse:min-w-11 items-center justify-center rounded-lg border border-input bg-background text-foreground shadow-sm transition-[background-color,border-color,color,box-shadow] focus:outline-hidden focus:ring-2 focus:ring-primary/30",
            isMoveRightDisabled ? "opacity-40 cursor-not-allowed bg-muted/20" : "hover:bg-primary hover:text-primary-foreground hover:border-primary"
          )}
        >
          <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Move selected items left"
          disabled={isMoveLeftDisabled}
          onClick={moveLeft}
          className={cn(
            "flex h-8 w-8 pointer-coarse:min-h-11 pointer-coarse:min-w-11 items-center justify-center rounded-lg border border-input bg-background text-foreground shadow-sm transition-[background-color,border-color,color,box-shadow] focus:outline-hidden focus:ring-2 focus:ring-primary/30",
            isMoveLeftDisabled ? "opacity-40 cursor-not-allowed bg-muted/20" : "hover:bg-primary hover:text-primary-foreground hover:border-primary"
          )}
        >
          <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
        </button>
      </div>

      {/* Pane 2: Selected */}
      <div className="flex flex-col flex-1 w-full rounded-xl border border-border bg-card shadow-sm overflow-hidden min-h-[220px]">
        <div className="flex items-center justify-between border-b border-border bg-muted/30 px-3 py-2 text-xs font-bold text-foreground">
          <span>{titles[1]}</span>
          <span className="text-muted-foreground">{checkedSelectedKeys.length}/{selectedItems.length}</span>
        </div>
        <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
          {selectedItems.length > 0 ? (
            selectedItems.map((item) => {
              const isChecked = checkedKeySet.has(item.value);
              return (
                <div
                  key={item.value}
                  onClick={() => toggleCheck(item.value)}
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors select-none",
                    isChecked ? "bg-primary/10 text-primary font-semibold" : "hover:bg-accent hover:text-accent-foreground text-foreground"
                  )}
                >
                  <input type="checkbox" checked={isChecked} onChange={() => {}} className="rounded border-input text-primary focus:ring-primary h-3.5 w-3.5" />
                  <span className="truncate">{item.label}</span>
                </div>
              );
            })
          ) : (
            <div className="p-4 text-center text-xs text-muted-foreground">No selected items</div>
          )}
        </div>
      </div>
    </div>
  );
}
