import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Alert, AlertDescription, AlertTitle } from './alert';

describe('Alert component', () => {
  it('renders alert title and description inside alert container', () => {
    render(
      <Alert variant="destructive">
        <AlertTitle>تنبيه هام</AlertTitle>
        <AlertDescription>حدث خطأ أثناء معالجة الطلب</AlertDescription>
      </Alert>
    );

    const alert = screen.getByRole('alert');
    expect(alert).toBeDefined();
    expect(alert).toHaveClass('border-destructive/50');
    expect(screen.getByText('تنبيه هام')).toBeDefined();
    expect(screen.getByText('حدث خطأ أثناء معالجة الطلب')).toBeDefined();
  });
});
