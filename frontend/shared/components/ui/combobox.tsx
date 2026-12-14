import * as React from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { cn } from "@shared/lib/utils";
import { useTl } from "@app/i18n/literals";

// ─── Types & Interfaces ──────────────────────────────────────────────────────

export interface ComboboxOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface ComboboxProps {
  id?: string;
  options: ComboboxOption[];
  value?: string;
  onChange?: (value: string, option?: ComboboxOption) => void;
  placeholder?: string;
  label?: string;
  disabled?: boolean;
  allowCustomValue?: boolean;
  className?: string;
}

export const Combobox = React.forwardRef<HTMLInputElement, ComboboxProps>(
  (
    {
      id,
      options,
      value = "",
      onChange,
      placeholder,
      label,
      disabled = false,
      allowCustomValue = false,
      className,
    },
    ref
  ) => {
    const tl = useTl();
    const resolvedPlaceholder = placeholder ?? tl('ابحث…');
    const [isOpen, setIsOpen] = React.useState(false);
    const [query, setQuery] = React.useState("");
    const [activeIndex, setActiveIndex] = React.useState<number>(-1);

    const containerRef = React.useRef<HTMLDivElement>(null);
    const inputRef = React.useRef<HTMLInputElement>(null);
    React.useImperativeHandle(ref, () => inputRef.current!);

    const listboxId = React.useId();
    const generatedInputId = React.useId();
    const inputId = id ?? generatedInputId;

    // Selected option object
    const selectedOption = React.useMemo(
      () => options.find((opt) => opt.value === value),
      [options, value]
    );

    // Sync query input text with selected option label when closed
    React.useEffect(() => {
      if (!isOpen) {
        setQuery(selectedOption ? selectedOption.label : value);
      }
    }, [selectedOption, value, isOpen]);

    // Filter matching options
    const filteredOptions = React.useMemo(() => {
      if (!query.trim() || !isOpen) return options;
      const q = query.toLowerCase().trim();
      return options.filter(
        (opt) =>
          opt.label.toLowerCase().includes(q) ||
          opt.value.toLowerCase().includes(q)
      );
    }, [options, query, isOpen]);

    // Close on outside click (only while open)
    React.useEffect(() => {
      if (!isOpen) return undefined;
      const handleOutsideClick = (e: MouseEvent) => {
        if (
          containerRef.current &&
          !containerRef.current.contains(e.target as Node)
        ) {
          setIsOpen(false);
        }
      };
      document.addEventListener("mousedown", handleOutsideClick);
      return () => document.removeEventListener("mousedown", handleOutsideClick);
    }, [isOpen]);

    const handleSelectOption = (opt: ComboboxOption) => {
      onChange?.(opt.value, opt);
      setQuery(opt.label);
      setIsOpen(false);
      setActiveIndex(-1);
    };

    const handleClear = (e: React.MouseEvent) => {
      e.stopPropagation();
      onChange?.("");
      setQuery("");
      setIsOpen(false);
      setActiveIndex(-1);
      inputRef.current?.focus();
    };

    const handleClosedKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter") {
        e.preventDefault();
        setIsOpen(true);
        setActiveIndex(0);
      }
    };

    const handleEnterKey = () => {
      if (activeIndex >= 0 && activeIndex < filteredOptions.length) {
        const opt = filteredOptions[activeIndex];
        if (opt && !opt.disabled) {
          handleSelectOption(opt);
        }
      } else if (allowCustomValue && query.trim()) {
        onChange?.(query.trim());
        setIsOpen(false);
      }
    };

    // Keyboard navigation model (ArrowDown/Up, Enter, Escape) while DOM focus remains in input
    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (disabled) return;

      if (!isOpen) {
        handleClosedKeyDown(e);
        return;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        setIsOpen(false);
        setActiveIndex(-1);
        return;
      }

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (prev < filteredOptions.length - 1 ? prev + 1 : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) => (prev > 0 ? prev - 1 : filteredOptions.length - 1));
      } else if (e.key === "Enter") {
        e.preventDefault();
        handleEnterKey();
      }
    };

  const activeOptionId = (() => {
    if (!isOpen || activeIndex < 0 || !filteredOptions[activeIndex]) return undefined;
    return listboxId + '-option-' + activeIndex;
  })();

    const renderOptions = () => (
      <>
        {/* Listbox Popup (role="listbox") */}
        {isOpen && (
          <div className="absolute z-50 mt-1.5 w-full overflow-hidden rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-float animate-in fade-in-50 zoom-in-95">
            <div
              id={listboxId}
              role="listbox"
              tabIndex={-1}
              className="max-h-60 space-y-0.5 overflow-x-hidden overflow-y-auto overscroll-contain rounded-lg [scrollbar-gutter:stable]"
            >
              {filteredOptions.length > 0 ? (
                filteredOptions.map((opt, index) => {
                  const isSelected = opt.value === value;
                  const isActive = index === activeIndex;
                  const optionId = `${listboxId}-option-${index}`;

                  return (
                    <div
                      key={opt.value}
                      id={optionId}
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={opt.disabled}
                      onClick={() => !opt.disabled && handleSelectOption(opt)}
                      onMouseEnter={() => setActiveIndex(index)}
                      className={cn(
                        "flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium cursor-pointer transition-colors select-none pointer-coarse:min-h-11",
                        isSelected
                          ? "bg-primary/10 text-primary font-semibold"
                          : "hover:bg-accent hover:text-accent-foreground text-foreground",
                        isActive && !isSelected && "bg-accent text-accent-foreground",
                        opt.disabled && "opacity-40 cursor-not-allowed"
                      )}
                    >
                      <span className="truncate">{opt.label}</span>
                      {isSelected && (
                        <Check className="h-3.5 w-3.5 text-primary stroke-[3]" />
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="p-3 text-center text-xs text-muted-foreground">
                  No matching results found
                </div>
              )}
            </div>
          </div>
        )}
      </>
    );

    const renderInput = () => (
      <>
        <div className="relative flex items-center">
          <Search className="absolute start-3 h-4 w-4 text-muted-foreground pointer-events-none" />

          {/* Combobox Input (role="combobox", aria-expanded, aria-controls, aria-activedescendant) */}
          <input
            id={inputId}
            ref={inputRef}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={isOpen}
            aria-controls={isOpen ? listboxId : undefined}
            aria-activedescendant={activeOptionId}
            disabled={disabled}
            placeholder={resolvedPlaceholder}
            value={query}
            onFocus={() => !disabled && setIsOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!isOpen) setIsOpen(true);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            className={cn(
              "w-full rounded-xl border border-input bg-background ps-9 pe-8 py-2.5 text-sm text-foreground placeholder:text-muted-foreground transition-[border-color,box-shadow] shadow-xs focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:border-primary disabled:opacity-50 disabled:cursor-not-allowed",
              isOpen && "border-primary ring-2 ring-primary/20"
            )}
          />

          {renderControls()}
        </div>
      </>
    );

    const renderControls = () => (
      <>
        <div className="absolute end-2.5 flex items-center gap-1 text-muted-foreground">
          {value && !disabled && (
            <button
              type="button"
              aria-label={tl('مسح التحديد')}
              onClick={handleClear}
              className="rounded hover:bg-accent p-0.5 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <ChevronDown
            className={cn(
              "h-4 w-4 transition-transform duration-200 pointer-events-none",
              isOpen && "rotate-180"
            )}
          />
        </div>
      </>
    );

    return (
      <div
        ref={containerRef}
        className={cn("relative w-full font-sans text-sm", className)}
      >
        {label && (
          <label id={`${inputId}-label`} htmlFor={inputId} className="block text-sm font-semibold mb-1.5 text-foreground">
            {label}
          </label>
        )}

        {renderInput()}

        {renderOptions()}
      </div>
    );
  }
);
Combobox.displayName = "Combobox";
