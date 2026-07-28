import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Textarea } from './textarea';

describe('Textarea component', () => {
  it('renders textarea element with placeholder', () => {
    render(<Textarea placeholder="أدخل الملاحظات هنا..." />);
    const textarea = screen.getByPlaceholderText('أدخل الملاحظات هنا...');
    expect(textarea).toBeDefined();
  });
});
