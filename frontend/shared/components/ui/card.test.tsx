import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from './card';

describe('Card component suite', () => {
  it('renders complete Card layout structure', () => {
    render(
      <Card>
        <CardHeader>
          <CardTitle>عنوان البطاقة</CardTitle>
          <CardDescription>وصف توضيحي للبطاقة</CardDescription>
        </CardHeader>
        <CardContent>محتوى البطاقة الأساسي</CardContent>
        <CardFooter>تذييل البطاقة</CardFooter>
      </Card>
    );

    expect(screen.getByText('عنوان البطاقة')).toBeDefined();
    expect(screen.getByText('وصف توضيحي للبطاقة')).toBeDefined();
    expect(screen.getByText('محتوى البطاقة الأساسي')).toBeDefined();
    expect(screen.getByText('تذييل البطاقة')).toBeDefined();
  });

  it('lifts the card with the soft card shadow', () => {
    render(<Card data-testid="card">x</Card>);
    expect(screen.getByTestId('card')).toHaveClass('shadow-card');
  });
});
