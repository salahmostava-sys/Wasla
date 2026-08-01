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
