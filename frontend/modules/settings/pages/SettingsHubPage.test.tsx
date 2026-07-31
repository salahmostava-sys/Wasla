import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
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
  it('production regression: compact tabs shrink the shell without forcing viewport height', () => {
    const { container } = renderSettings('profile');

    const shell = container.querySelector<HTMLElement>('[data-settings-shell="profile"]');
    expect(shell).not.toBeNull();
    expect(shell).toHaveStyle({ maxWidth: '860px' });
    expect(shell?.style.minHeight).toBe('');

    const content = shell?.querySelector('main');
    expect(content).toHaveClass('min-w-0');
    expect(content).not.toHaveClass('overflow-auto');
  });

  it('keeps data-heavy tabs wide', () => {
    const { container } = renderSettings('activity');

    const shell = container.querySelector<HTMLElement>('[data-settings-shell="activity"]');
    expect(shell).toHaveStyle({ maxWidth: '1600px' });
  });

  it('exposes section navigation on mobile while keeping the desktop sidebar', () => {
    renderSettings('activity');

    expect(screen.getByRole('combobox', { name: /choose settings section|اختر قسم الإعدادات/i })).toBeInTheDocument();
    expect(screen.getByRole('navigation').closest('aside')).toHaveClass('hidden', 'md:flex');
  });
});
