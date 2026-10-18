import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

const { usePermissionsMock } = vi.hoisted(() => ({ usePermissionsMock: vi.fn() }));

vi.mock('@shared/hooks/usePermissions', () => ({
  usePermissions: (pageKey: string) => usePermissionsMock(pageKey),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ i18n: { language: 'ar' } }),
}));

const { default: PageGuard } = await import('./PageGuard');

const DENY_ALL = { can_view: false, can_edit: false, can_delete: false };
const ALLOW_VIEW = { can_view: true, can_edit: false, can_delete: false };

describe('PageGuard', () => {
  beforeEach(() => {
    usePermissionsMock.mockReset();
  });

  it('renders children when the page may be viewed', () => {
    usePermissionsMock.mockReturnValue({ permissions: ALLOW_VIEW, loading: false });
    render(<PageGuard pageKey="salaries"><p>secret content</p></PageGuard>);
    expect(screen.getByText('secret content')).toBeInTheDocument();
  });

  it('checks the permission key it was given', () => {
    usePermissionsMock.mockReturnValue({ permissions: ALLOW_VIEW, loading: false });
    render(<PageGuard pageKey="vehicle_assignment"><p>ok</p></PageGuard>);
    expect(usePermissionsMock).toHaveBeenCalledWith('vehicle_assignment');
  });

  it('denies by default and hides the children', () => {
    usePermissionsMock.mockReturnValue({ permissions: DENY_ALL, loading: false });
    render(<PageGuard pageKey="salaries"><p>secret content</p></PageGuard>);
    expect(screen.queryByText('secret content')).not.toBeInTheDocument();
  });

  it('names the required permission key in the denial message', () => {
    // Without this the user reports "access denied" with no detail and the admin
    // guesses which switch to flip. That guess is silently wrong when a route
    // guards on a key other than the one they expect.
    usePermissionsMock.mockReturnValue({ permissions: DENY_ALL, loading: false });
    render(<PageGuard pageKey="vehicle_assignment"><p>secret</p></PageGuard>);

    const badge = screen.getByTestId('pageguard-required-permission');
    expect(badge).toHaveTextContent('vehicle_assignment');
  });

  it('shows neither children nor a denial while permissions are loading', () => {
    usePermissionsMock.mockReturnValue({ permissions: DENY_ALL, loading: true });
    render(<PageGuard pageKey="salaries"><p>secret content</p></PageGuard>);

    expect(screen.queryByText('secret content')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pageguard-required-permission')).not.toBeInTheDocument();
  });

  it('shows a skeleton, not a spinner, while permissions are loading', () => {
    usePermissionsMock.mockReturnValue({ permissions: DENY_ALL, loading: true });
    const { container } = render(<PageGuard pageKey="salaries"><p>secret content</p></PageGuard>);

    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
    expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
    expect(container.querySelector('.animate-spin')).toBeNull();
  });
});
