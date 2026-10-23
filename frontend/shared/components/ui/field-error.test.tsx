import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FieldError, fieldErrorProps } from './field-error';

describe('FieldError', () => {
  it('renders nothing without a message', () => {
    const { container } = render(<FieldError id="amount" message={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders an announced message the control can point at', () => {
    render(
      <>
        <input id="amount" {...fieldErrorProps('amount', 'أدخل المبلغ')} />
        <FieldError id="amount" message="أدخل المبلغ" />
      </>,
    );
    const input = screen.getByRole('textbox');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('أدخل المبلغ');
    expect(screen.getByRole('alert')).toHaveTextContent('أدخل المبلغ');
  });

  it('leaves a valid control unmarked', () => {
    expect(fieldErrorProps('amount', null)).toEqual({ 'aria-invalid': undefined, 'aria-describedby': undefined });
  });
});
