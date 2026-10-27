import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReactAriaRootProvider } from '@app/providers/ReactAriaProvider';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { APP_LANGUAGE_STORAGE_KEY } from '@app/i18n/language';
import { ServerFunctionError } from '@services/serverFunction';
import { TelegramExecutiveAccessPanel } from './TelegramAccessPanels';

const {
  authState,
  createLinkMock,
  getActorCandidatesMock,
  getActorMappingsMock,
  toastMock,
} = vi.hoisted(() => ({
  authState: { user: { id: 'self-user' } as { id: string } | null },
  createLinkMock: vi.fn(),
  getActorCandidatesMock: vi.fn(),
  getActorMappingsMock: vi.fn(),
  toastMock: vi.fn(),
}));

vi.mock('@services/telegramService', async (importOriginal) => ({
  ...await importOriginal<typeof import('@services/telegramService')>(),
  createTelegramActorLink: createLinkMock,
  getTelegramActorCandidates: getActorCandidatesMock,
  getTelegramActorMappings: getActorMappingsMock,
}));
vi.mock('@app/providers/AuthContext', () => ({ useAuth: () => ({ user: authState.user }) }));
vi.mock('@shared/hooks/use-toast', () => ({ useToast: () => ({ toast: toastMock }) }));

function renderPanel() {
  return render(
    <MemoryRouter>
      <LanguageProvider>
        <ReactAriaRootProvider><TelegramExecutiveAccessPanel canEdit /></ReactAriaRootProvider>
      </LanguageProvider>
    </MemoryRouter>,
  );
}

describe('Telegram actor link creation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'en');
    authState.user = { id: 'self-user' };
    getActorMappingsMock.mockResolvedValue({ rows: [] });
    getActorCandidatesMock.mockResolvedValue({ rows: [{ id: 'other-user', name: 'Someone Else' }] });
  });

  it('creates the code for the signed-in account only, with no way to pick another user', async () => {
    createLinkMock.mockResolvedValue({ code: 'ABCDEF1234', expires_at: '2026-08-21T12:10:00.000Z' });
    renderPanel();

    expect(await screen.findByText(/created for your own account only/u)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Wasla user/u })).not.toBeInTheDocument();
    expect(screen.queryByText('Someone Else')).not.toBeInTheDocument();
    expect(getActorCandidatesMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Link code' }));

    expect(await screen.findByText('/link ABCDEF1234')).toBeInTheDocument();
    expect(createLinkMock).toHaveBeenCalledWith({
      userId: 'self-user', roles: ['executive'], executiveDomains: ['executive.summary'],
    });
  });

  it('keeps link creation disabled while there is no signed-in user', async () => {
    authState.user = null;
    renderPanel();

    await waitFor(() => expect(getActorMappingsMock).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Link code' })).toBeDisabled();
  });

  it('explains that an active link must be disabled first when the server answers 409', async () => {
    createLinkMock.mockRejectedValue(new ServerFunctionError(
      'This Wasla account already has an active Telegram link. Disable it before linking again', 409,
    ));
    renderPanel();

    fireEvent.click(await screen.findByRole('button', { name: 'Link code' }));

    await waitFor(() => expect(toastMock).toHaveBeenCalledWith({
      title: 'Your account already has an active Telegram link. Disable the current link first, then create a new code.',
      variant: 'destructive',
    }));
    expect(screen.queryByText(/^\/link /u)).not.toBeInTheDocument();
  });

  it('shows the server message for any other failure', async () => {
    createLinkMock.mockRejectedValue(new ServerFunctionError(
      'A Telegram link code can only be created for your own Wasla account', 403,
    ));
    renderPanel();

    fireEvent.click(await screen.findByRole('button', { name: 'Link code' }));

    await waitFor(() => expect(toastMock).toHaveBeenCalledWith({
      title: 'A Telegram link code can only be created for your own Wasla account',
      variant: 'destructive',
    }));
  });
});
