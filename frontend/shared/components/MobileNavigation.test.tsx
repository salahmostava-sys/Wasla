import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { MobileNavigation } from './MobileNavigation';

vi.mock('@app/providers/LanguageContext', () => ({ useLanguage: () => ({ lang: 'ar' }) }));
vi.mock('@shared/hooks/usePermissions', () => ({
  usePermissionMap: () => ({ permissionsByPage: { orders: { can_view: true }, salaries: { can_view: false } } }),
}));
vi.mock('./AppSidebarTrigger', () => ({ AppSidebarTrigger: ({ label }: { label: string }) => <button>{label}</button> }));

describe('mobile navigation', () => {
  it('offers permitted shortcuts and marks the current destination', () => {
    render(<MemoryRouter initialEntries={['/orders']}><MobileNavigation /></MemoryRouter>);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'الطلبات' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'المزيد' })).toBeInTheDocument();
  });
});
