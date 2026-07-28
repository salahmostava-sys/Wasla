import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './collapsible';

describe('Collapsible component', () => {
  it('renders trigger button and collapsible structure', () => {
    render(
      <Collapsible defaultOpen>
        <CollapsibleTrigger>عرض التفاصيل</CollapsibleTrigger>
        <CollapsibleContent>تفاصيل إضافية ممتدة</CollapsibleContent>
      </Collapsible>
    );

    expect(screen.getByText('عرض التفاصيل')).toBeDefined();
    expect(screen.getByText('تفاصيل إضافية ممتدة')).toBeDefined();
  });
});
