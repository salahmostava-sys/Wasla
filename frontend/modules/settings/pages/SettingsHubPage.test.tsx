import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@shared/hooks/usePermissions', () => ({
  usePermissions: () => ({ permissions: { can_view: true }, loading: false }),
}));
import SettingsHub from './SettingsHubPage';

function renderSettings(tab: string) {
  return render(
    <MemoryRouter initialEntries={[`/settings?tab=${tab}`]}>
      <Routes>
        <Route path="/settings" element={<SettingsHub />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('SettingsHubPage layout', () => {
  it('keeps the settings shell stable when switching to compact tabs', () => {
    const { container } = renderSettings('profile');

    const shell = container.querySelector<HTMLElement>('[data-settings-shell="profile"]');
    expect(shell).not.toBeNull();
    expect(shell).toHaveStyle({ maxWidth: '1600px' });
    expect(shell?.style.minHeight).toBe('');

    const content = screen.getByRole('region', { name: /محتوى الإعدادات|Settings content/i });
    expect(content).toHaveClass('min-w-0');
    expect(content).not.toHaveClass('overflow-auto');
  });

  it('does not add another main landmark inside the application layout', () => {
    render(<main><MemoryRouter><SettingsHub /></MemoryRouter></main>);
    expect(screen.getAllByRole('main')).toHaveLength(1);
  });

  it('keeps data-heavy tabs on the same shell width', () => {
    const { container } = renderSettings('activity');

    const shell = container.querySelector<HTMLElement>('[data-settings-shell="activity"]');
    expect(shell).toHaveStyle({ maxWidth: '1600px' });
  });

  it('exposes section navigation on mobile while keeping the desktop sidebar', () => {
    renderSettings('activity');

    // HeroUI's select trigger is a button advertising a listbox, where Radix's carried
    // `role="combobox"`. Both are valid ARIA for a select; the query follows the markup.
    expect(screen.getByRole('button', { name: /choose settings section|اختر قسم الإعدادات/i })).toBeInTheDocument();
    const navigation = screen.getByRole('navigation', { name: /أقسام الإعدادات|Settings sections/i });
    const aside = navigation.closest('aside');
    expect(aside).toHaveClass('hidden', 'md:flex', 'md:sticky');
    const sectionLinks = within(navigation).getAllByRole('link');
    expect(sectionLinks).toHaveLength(7);
    expect(sectionLinks[0]).toHaveAttribute('href', '/settings?tab=general');
    expect(sectionLinks[3]).toHaveAttribute('href', '/settings?tab=payslip');
    expect(within(navigation).queryByRole('link', { name: /تيليجرام|Telegram/u })).not.toBeInTheDocument();
    expect(within(navigation).queryByText(/المنشأة والتكاملات|Organization & Integrations/)).not.toBeInTheDocument();
    expect(within(navigation).queryByText(/الرواتب والمالية|Payroll & Finance/)).not.toBeInTheDocument();
    expect(within(navigation).queryByText(/الحسابات والرقابة|Accounts & Governance/)).not.toBeInTheDocument();
  });

  it('sends old Telegram tab links to the standalone Telegram page', () => {
    render(
      <MemoryRouter initialEntries={['/settings?tab=telegram']}>
        <Routes>
          <Route path="/settings" element={<SettingsHub />} />
          <Route path="/telegram" element={<p>telegram page</p>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('telegram page')).toBeInTheDocument();
  });
});
