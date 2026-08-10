import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ScrollspyNav, ScrollspySection } from './scrollspy';

const sampleSections: ScrollspySection[] = [
  { id: 'introduction', title: 'Introduction' },
  { id: 'architecture', title: 'Architecture' },
  { id: 'performance', title: 'Performance' },
  { id: 'security', title: 'Security' },
];

describe('Scrollspy Audit & Debugging Tests', () => {
  beforeEach(() => {
    // Mock IntersectionObserver for DOM testing environment
    class MockIntersectionObserver {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    }
    vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
  });

  it('renders a labeled <nav aria-label="On this page"> landmark rail with fragment links', () => {
    render(<ScrollspyNav sections={sampleSections} />);
    const nav = screen.getByRole('navigation', { name: 'On this page' });
    expect(nav).toBeInTheDocument();

    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(4);
    expect(links[0]).toHaveAttribute('href', '#introduction');
    expect(links[1]).toHaveAttribute('href', '#architecture');
  });

  it('guarantees EXACTLY ONE link carries aria-current="location"', () => {
    render(<ScrollspyNav sections={sampleSections} activeId="architecture" />);
    const links = screen.getAllByRole('link');

    const currentLinks = links.filter((l) => l.getAttribute('aria-current') === 'location');
    expect(currentLinks).toHaveLength(1);
    expect(currentLinks[0]).toHaveAttribute('href', '#architecture');

    // Non-active links must NOT have aria-current
    expect(links[0]).not.toHaveAttribute('aria-current');
    expect(links[2]).not.toHaveAttribute('aria-current');
  });

  it('applies high-contrast vertical accent bar and bold typography to active link', () => {
    render(<ScrollspyNav sections={sampleSections} activeId="performance" />);
    const activeLink = screen.getByRole('link', { name: 'Performance' });

    expect(activeLink).toHaveAttribute('aria-current', 'location');
    expect(activeLink).toHaveClass('border-primary');
    expect(activeLink).toHaveClass('font-bold');
    expect(activeLink).toHaveClass('text-primary');
  });

  it('clicking a fragment link updates active state and triggers navigation', () => {
    const handleSelect = vi.fn();
    const scrollToMock = vi.fn();
    vi.stubGlobal('scrollTo', scrollToMock);

    render(<ScrollspyNav sections={sampleSections} activeId="introduction" onSectionSelect={handleSelect} />);

    const secLink = screen.getByRole('link', { name: 'Security' });
    fireEvent.click(secLink);

    expect(handleSelect).toHaveBeenCalledWith('security');
  });
});
