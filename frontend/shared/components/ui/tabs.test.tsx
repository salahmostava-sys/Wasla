import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './tabs';

describe('Tabs component', () => {
  it('renders tab list, active tab trigger and tab content', () => {
    render(
      <Tabs defaultValue="tab-1">
        <TabsList>
          <TabsTrigger value="tab-1">البيانات العامة</TabsTrigger>
          <TabsTrigger value="tab-2">الإعدادات</TabsTrigger>
        </TabsList>
        <TabsContent value="tab-1">محتوى البيانات العامة</TabsContent>
        <TabsContent value="tab-2">محتوى الإعدادات</TabsContent>
      </Tabs>
    );

    const firstTab = screen.getByRole('tab', { name: 'البيانات العامة' });
    const secondTab = screen.getByRole('tab', { name: 'الإعدادات' });

    expect(firstTab).toHaveAttribute('data-state', 'active');
    expect(screen.getByText('محتوى البيانات العامة')).toBeDefined();

    fireEvent.click(secondTab);
    expect(secondTab).toHaveAttribute('data-state', 'active');
    expect(screen.getByText('محتوى الإعدادات')).toBeVisible();
  });
});

describe('segmented look', () => {
  it('draws a soft-fill track with a white 9px pill for the selected tab', () => {
    render(
      <Tabs defaultValue="a">
        <TabsList aria-label="views">
          <TabsTrigger value="a">A</TabsTrigger>
          <TabsTrigger value="b">B</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    expect(screen.getByRole('tablist')).toHaveClass('bg-muted', 'rounded-lg');
    const selected = screen.getByRole('tab', { name: 'A' });
    expect(selected).toHaveClass('rounded-[9px]', 'data-[state=active]:bg-card', 'data-[state=active]:shadow-[0_1px_2px_rgba(14,24,48,0.08)]');
    expect(selected.className).not.toContain('data-[state=active]:border-[var(--ds-border-strong)]');
  });
});
