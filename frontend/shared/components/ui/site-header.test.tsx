import { render, screen, within } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { SiteHeader, NavLink, NavItem } from './site-header';

const sampleNavItems: NavItem[] = [
  { href: '/', label: 'Home' },
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/salaries', label: 'Salaries', badge: 3 },
  { href: '/settings', label: 'Settings' },
];

describe('SiteHeader & Navbar Audit & Debugging Tests', () => {
  it('renders a page-level <header role="banner"> landmark', () => {
    render(<SiteHeader navItems={sampleNavItems} currentPath="/dashboard" />);
    const header = screen.getByRole('banner');
    expect(header).toBeInTheDocument();
    expect(header.tagName.toLowerCase()).toBe('header');
  });

  it('renders a <nav aria-label="Main"> wrapping ONLY destination links (brand & actions remain outside)', () => {
    render(
      <SiteHeader
        navItems={sampleNavItems}
        currentPath="/dashboard"
        brand={<span data-testid="brand-mark">AppLogo</span>}
        actions={<button data-testid="action-btn">Login</button>}
      />
    );

    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(nav).toBeInTheDocument();

    const brandEl = screen.getByTestId('brand-mark');
    const actionEl = screen.getByTestId('action-btn');

    // Brand and action buttons must NOT be inside the <nav> element
    expect(nav).not.toContainElement(brandEl);
    expect(nav).not.toContainElement(actionEl);

    // Destination links MUST be inside <nav>
    const navLinks = within(nav).getAllByRole('link');
    expect(navLinks).toHaveLength(4);
  });

  it('marks the current page link with aria-current="page"', () => {
    render(<SiteHeader navItems={sampleNavItems} currentPath="/salaries" />);
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const navLinks = within(nav).getAllByRole('link');

    const currentLink = navLinks.find((l) => l.getAttribute('aria-current') === 'page');
    expect(currentLink).toBeInTheDocument();
    expect(currentLink).toHaveAttribute('href', '/salaries');
    expect(currentLink).toHaveTextContent('Salaries');

    // Non-current links in <nav> must NOT carry aria-current
    const nonCurrentLinks = navLinks.filter((l) => l.getAttribute('aria-current') !== 'page');
    expect(nonCurrentLinks).toHaveLength(3);
  });

  it('NavLink styling applies class targeting [aria-current="page"] attribute selector', () => {
    render(<NavLink href="/dashboard" isCurrent={true}>Dashboard</NavLink>);
    const link = screen.getByRole('link');

    expect(link).toHaveAttribute('aria-current', 'page');
    expect(link).toHaveClass('aria-[current=page]:font-bold');
    expect(link).toHaveClass('aria-[current=page]:text-primary');
  });
});
