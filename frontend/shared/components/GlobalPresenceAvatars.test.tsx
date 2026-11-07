import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GlobalPresenceAvatars } from './GlobalPresenceAvatars';

const presenceMock = vi.hoisted(() => vi.fn());

vi.mock('@shared/hooks/usePagePresence', () => ({
  usePagePresence: (...args: unknown[]) => presenceMock(...args),
}));

vi.mock('@app/providers/AuthContext', () => ({
  useAuth: () => ({ role: 'viewer', user: { id: 'me' } }),
}));

function stubViewport(isXl: boolean) {
  vi.stubGlobal('matchMedia', vi.fn(() => ({
    matches: isXl,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })));
}

const renderAvatars = () => render(
  <MemoryRouter initialEntries={['/employees']}>
    <GlobalPresenceAvatars />
  </MemoryRouter>,
);

describe('GlobalPresenceAvatars', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    presenceMock.mockReset();
  });

  it('shows the other online users from the xl breakpoint up', () => {
    stubViewport(true);
    presenceMock.mockReturnValue({ onlineUsers: [{ userId: 'colleague', name: 'Sara', color: '#000' }] });

    renderAvatars();

    expect(screen.getByTitle('Sara')).toBeInTheDocument();
  });

  it('keeps broadcasting the current user below xl without rendering the hidden avatars', () => {
    stubViewport(false);
    presenceMock.mockReturnValue({ onlineUsers: [{ userId: 'colleague', name: 'Sara', color: '#000' }] });

    renderAvatars();

    expect(presenceMock).toHaveBeenCalledWith('global', '/employees');
    expect(screen.queryByTitle('Sara')).not.toBeInTheDocument();
  });
});
