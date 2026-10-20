import React from 'react';
import { Input, type InputProps } from './input';
import { Label } from './label';

/**
 * Derived from `InputProps` rather than from `React.ComponentProps<"input">`, since
 * this is a composition of the app's own `Label` and `Input` — its contract should be
 * whatever `Input` accepts, not whatever the DOM accepts.
 *
 * The distinction became load-bearing when `Input` moved to HeroUI: react-aria types
 * several attributes more strictly than the DOM does (`spellCheck` as `"true" |
 * "false"` rather than a boolean, a controlled `value` as a single string rather than
 * also `readonly string[]`), so raw DOM props no longer describe what can be passed
 * through. HeroUI's own `label` prop is replaced because this component renders the
 * label itself, through `Label`, and never forwards it.
 */
export interface BaseInputProps extends Omit<InputProps, 'label'> {
  label: string;
  error?: string;
  containerClassName?: string;
}

export const BaseInput = React.forwardRef<HTMLInputElement, BaseInputProps>(
  ({ label, error, className = '', containerClassName = '', id, ...props }, ref) => {
    // Generate a stable ID if none is provided to link label and input for accessibility
    const generatedId = React.useId();
    const inputId = id || generatedId;

    return (
      <div className={`space-y-2 ${containerClassName}`}>
        <Label
          htmlFor={inputId}
          required={props.required}
          className={`text-sm font-medium ${error ? 'text-destructive' : 'text-foreground'}`}
        >
          {label}
        </Label>
        <Input
          id={inputId}
          aria-label={label}
          ref={ref}
          // `focus-within`, not `focus-visible`: the class list lands on the field
          // box that wraps the input, so the ring has to react to focus *inside* it.
          className={`${error ? 'border-destructive focus-within:ring-destructive/20' : ''} ${className}`}
          aria-invalid={!!error}
          aria-errormessage={error ? `${inputId}-error` : undefined}
          {...props}
        />
        {error && (
          <p id={`${inputId}-error`} className="text-sm text-destructive animate-in slide-in-from-top-1">
            {error}
          </p>
        )}
      </div>
    );
  }
);

BaseInput.displayName = 'BaseInput';
