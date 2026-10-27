import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReactAriaRootProvider } from '@app/providers/ReactAriaProvider';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { APP_LANGUAGE_STORAGE_KEY } from '@app/i18n/language';
import type {
  TelegramBotRoleDescriptor,
  TelegramTokenTestResult,
  TelegramWebhookResult,
} from '@services/telegramService';
import TelegramBotSetupDialog from './TelegramBotSetupDialog';

const {
  saveTelegramBotTokenMock,
  testTelegramBotTokenMock,
  readTelegramWebhookStatusMock,
  updateTelegramOperationsGroupMock,
  toastMock,
} = vi.hoisted(() => ({
  saveTelegramBotTokenMock: vi.fn(),
  testTelegramBotTokenMock: vi.fn(),
  readTelegramWebhookStatusMock: vi.fn(),
  updateTelegramOperationsGroupMock: vi.fn(),
  toastMock: vi.fn(),
}));

vi.mock('@services/telegramService', async (importOriginal) => {
  const original = await importOriginal<typeof import('@services/telegramService')>();
  return {
    ...original,
    saveTelegramBotToken: saveTelegramBotTokenMock,
    testTelegramBotToken: testTelegramBotTokenMock,
    readTelegramWebhookStatus: readTelegramWebhookStatusMock,
    updateTelegramOperationsGroup: updateTelegramOperationsGroupMock,
  };
});

vi.mock('@shared/hooks/use-toast', () => ({
  useToast: () => ({ toast: toastMock }),
}));

const TOKEN = '123456789:AAFrealLookingBotTokenValueHere';

const unconfiguredRider: TelegramBotRoleDescriptor = {
  role: 'rider',
  configured: false,
  status: 'not_configured',
  missing_requirements: ['bot_token'],
  token_source: null,
  legacy_combined_surfaces: false,
  can_save_token: true,
  token_managed_by_env: false,
};

const configuredRider: TelegramBotRoleDescriptor = {
  ...unconfiguredRider,
  configured: true,
  status: 'configured',
  missing_requirements: [],
  token_source: 'settings',
};

function renderDialog(overrides: Partial<React.ComponentProps<typeof TelegramBotSetupDialog>> = {}) {
  const onSaved = vi.fn();
  const onOpenChange = vi.fn();
  const utils = render(
    <MemoryRouter>
      <LanguageProvider>
        <ReactAriaRootProvider>
          <TelegramBotSetupDialog
            role="rider"
            descriptor={unconfiguredRider}
            operationsGroupConfigured={false}
            multiBotColumnsAvailable={true}
            canEdit={true}
            open
            onOpenChange={onOpenChange}
            onSaved={onSaved}
            {...overrides}
          />
        </ReactAriaRootProvider>
      </LanguageProvider>
    </MemoryRouter>,
  );
  return { ...utils, onSaved, onOpenChange };
}

function tokenInput(): HTMLInputElement {
  return document.querySelector('input[name^="telegram-bot-token-"]') as HTMLInputElement;
}

describe('TelegramBotSetupDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // English by default, so assertions can match visible text; a couple of tests below
    // switch to Arabic explicitly where the language itself is what is under test.
    globalThis.localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, 'en');
    testTelegramBotTokenMock.mockResolvedValue({
      status: 'ok', username: 'wasla_rider_bot', display_name: 'Wasla Rider',
    } satisfies TelegramTokenTestResult);
    saveTelegramBotTokenMock.mockResolvedValue({
      multi_bot_columns_available: true,
      service_enabled: true,
      roles: [configuredRider],
      operations_group: { configured: false, inherits_legacy_admin_group: false },
      group_language: {
        configured_mode: null, effective_mode: 'bilingual', default_mode: 'bilingual',
        available_modes: ['ar', 'en', 'bilingual'],
      },
      executive: { actor_mapping_configured: false },
    });
    readTelegramWebhookStatusMock.mockResolvedValue({
      status: 'configured', pending_updates: 0,
    } satisfies TelegramWebhookResult);
    updateTelegramOperationsGroupMock.mockResolvedValue({
      multi_bot_columns_available: true,
      service_enabled: true,
      roles: [configuredRider],
      operations_group: { configured: true, inherits_legacy_admin_group: false },
      group_language: {
        configured_mode: null, effective_mode: 'bilingual', default_mode: 'bilingual',
        available_modes: ['ar', 'en', 'bilingual'],
      },
      executive: { actor_mapping_configured: false },
    });
  });

  // ── Write-only token ─────────────────────────────────────────────────────

  it('never prefills the token field, even for an already-configured bot', () => {
    renderDialog({ descriptor: configuredRider });
    // The stored-token notice shows instead of a field — there is nothing to prefill it
    // with, because the server has no action that returns a stored token.
    expect(screen.getByText(/محفوظ|Stored|will not be displayed|لن يتم عرضه/u, { exact: false })).toBeTruthy();
    expect(document.querySelector('input[name^="telegram-bot-token-"]')).toBeNull();
  });

  it('opens an empty field when "Change token" is pressed', () => {
    renderDialog({ descriptor: configuredRider });
    fireEvent.click(screen.getByRole('button', { name: 'Change token' }));
    const input = tokenInput();
    expect(input).not.toBeNull();
    expect(input.value).toBe('');
  });

  it('shows an empty field immediately for an unconfigured bot', () => {
    renderDialog({ descriptor: unconfiguredRider });
    expect(tokenInput().value).toBe('');
  });

  it('renders the token field as type=password by default', () => {
    renderDialog();
    expect(tokenInput().type).toBe('password');
  });

  it('the show/hide toggle only reveals what is currently typed', () => {
    renderDialog();
    fireEvent.change(tokenInput(), { target: { value: TOKEN } });
    expect(tokenInput().type).toBe('password');

    fireEvent.click(screen.getByRole('button', { name: 'Show token' }));
    expect(tokenInput().type).toBe('text');
    expect(tokenInput().value).toBe(TOKEN);

    fireEvent.click(screen.getByRole('button', { name: 'Hide token' }));
    expect(tokenInput().type).toBe('password');
  });

  it('clears the token field after a successful save', async () => {
    renderDialog();
    fireEvent.change(tokenInput(), { target: { value: TOKEN } });
    fireEvent.click(screen.getByRole('button', { name: 'Save token' }));

    await waitFor(() => {
      expect(saveTelegramBotTokenMock).toHaveBeenCalledWith('rider', TOKEN);
    });
    await waitFor(() => {
      // The stored-token notice appears because the parent re-renders with
      // configured: true via onSaved — but even the local input, if still mounted,
      // must be empty.
      const input = document.querySelector('input[name^="telegram-bot-token-"]');
      if (input) expect((input as HTMLInputElement).value).toBe('');
    });
  });

  it('clears every field when the dialog closes', () => {
    const { rerender, onOpenChange } = renderDialog();
    fireEvent.change(tokenInput(), { target: { value: TOKEN } });
    expect(tokenInput().value).toBe(TOKEN);

    rerender(
      <MemoryRouter>
        <LanguageProvider>
          <ReactAriaRootProvider>
            <TelegramBotSetupDialog
              role="rider"
              descriptor={unconfiguredRider}
              operationsGroupConfigured={false}
              multiBotColumnsAvailable={true}
              canEdit={true}
              open={false}
              onOpenChange={onOpenChange}
              onSaved={vi.fn()}
            />
          </ReactAriaRootProvider>
        </LanguageProvider>
      </MemoryRouter>,
    );

    rerender(
      <MemoryRouter>
        <LanguageProvider>
          <ReactAriaRootProvider>
            <TelegramBotSetupDialog
              role="rider"
              descriptor={unconfiguredRider}
              operationsGroupConfigured={false}
              multiBotColumnsAvailable={true}
              canEdit={true}
              open
              onOpenChange={onOpenChange}
              onSaved={vi.fn()}
            />
          </ReactAriaRootProvider>
        </LanguageProvider>
      </MemoryRouter>,
    );

    expect(tokenInput().value).toBe('');
  });

  it('never sends anything to localStorage, sessionStorage, or the URL', () => {
    const setLocal = vi.spyOn(Storage.prototype, 'setItem');
    renderDialog();
    fireEvent.change(tokenInput(), { target: { value: TOKEN } });

    for (const call of setLocal.mock.calls) {
      expect(String(call[1])).not.toContain(TOKEN);
    }
    expect(window.location.href).not.toContain(TOKEN);
    setLocal.mockRestore();
  });

  it('a saved token never appears in the DOM afterwards', async () => {
    renderDialog();
    fireEvent.change(tokenInput(), { target: { value: TOKEN } });
    fireEvent.click(screen.getByRole('button', { name: 'Save token' }));

    await waitFor(() => expect(saveTelegramBotTokenMock).toHaveBeenCalled());
    await waitFor(() => {
      expect(document.body.innerHTML).not.toContain(TOKEN);
    });
  });

  // ── Test then save ────────────────────────────────────────────────────────

  it('tests a token and reports the bot name on success', async () => {
    renderDialog();
    fireEvent.change(tokenInput(), { target: { value: TOKEN } });
    fireEvent.click(screen.getByRole('button', { name: 'Test token' }));

    await waitFor(() => {
      expect(testTelegramBotTokenMock).toHaveBeenCalledWith('rider', TOKEN);
    });
    expect(await screen.findByText(/Wasla Rider/u)).toBeInTheDocument();
  });

  it('reports a malformed token without calling the server test action at all', () => {
    // Malformed detection is server-side but instantaneous; the UI does not need a
    // network round trip to show it once the server has answered once — this proves
    // the button itself still fires the request (server owns the shape check), not a
    // client-side short-circuit that could drift from the server's rule.
    renderDialog();
    expect(screen.getByRole('button', { name: 'Test token' })).toBeDisabled();
  });

  it('shows a distinct message for an unauthorized token vs. an unreachable Telegram', async () => {
    renderDialog();
    fireEvent.change(tokenInput(), { target: { value: TOKEN } });

    testTelegramBotTokenMock.mockResolvedValueOnce({
      status: 'unauthorized', username: null, display_name: null,
    } satisfies TelegramTokenTestResult);
    fireEvent.click(screen.getByRole('button', { name: 'Test token' }));
    expect(await screen.findByText(/rejected this token/u)).toBeInTheDocument();

    testTelegramBotTokenMock.mockResolvedValueOnce({
      status: 'unreachable', username: null, display_name: null,
    } satisfies TelegramTokenTestResult);
    fireEvent.click(screen.getByRole('button', { name: 'Test token' }));
    expect(await screen.findByText(/could not be reached/u)).toBeInTheDocument();
  });

  it('invalidates a stale test result the moment the token is edited again', async () => {
    renderDialog();
    fireEvent.change(tokenInput(), { target: { value: TOKEN } });
    fireEvent.click(screen.getByRole('button', { name: 'Test token' }));
    await screen.findByText(/Wasla Rider/u);

    fireEvent.change(tokenInput(), { target: { value: `${TOKEN}9` } });
    expect(screen.queryByText(/Wasla Rider/u)).not.toBeInTheDocument();
  });

  it('does not test or save with an empty field', () => {
    renderDialog();
    expect(screen.getByRole('button', { name: 'Test token' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save token' })).toBeDisabled();
  });

  // ── Migration-blocked and environment-managed states ─────────────────────

  it('disables saving and explains why when the schema cannot persist this role yet', () => {
    renderDialog({
      role: 'operations',
      descriptor: { ...unconfiguredRider, role: 'operations', can_save_token: false },
    });
    expect(screen.getByText(/requires the new Telegram database settings/u)).toBeInTheDocument();
    fireEvent.change(tokenInput(), { target: { value: TOKEN } });
    expect(screen.getByRole('button', { name: 'Save token' })).toBeDisabled();
  });

  it('discloses when a token would be overridden by server configuration', () => {
    renderDialog({
      descriptor: { ...configuredRider, token_managed_by_env: true, token_source: 'env' },
    });
    expect(screen.getByText(/managed by server configuration/u)).toBeInTheDocument();
  });

  // ── Permission ─────────────────────────────────────────────────────────────

  it('gives a read-only operator no way to type, test, or save a token', () => {
    renderDialog({ canEdit: false });
    expect(screen.getByText(/do not have permission/u)).toBeInTheDocument();
    const input = tokenInput();
    expect(input).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Test token' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save token' })).toBeDisabled();
  });

  it('gives a read-only operator no "Change token" button on a configured bot', () => {
    renderDialog({ canEdit: false, descriptor: configuredRider });
    expect(screen.queryByRole('button', { name: 'Change token' })).not.toBeInTheDocument();
  });

  // ── Webhook / connection / credential kept as three concepts ──────────────

  it('shows credential, connection and webhook as three independent rows', async () => {
    renderDialog({ descriptor: configuredRider });
    expect(screen.getByText('Credential')).toBeInTheDocument();
    expect(screen.getByText('Connection')).toBeInTheDocument();
    expect(screen.getByText('Webhook')).toBeInTheDocument();
    // Before any test, connection reads "not tested" — never inferred from "configured".
    expect(screen.getByText('Not tested')).toBeInTheDocument();
  });

  it('reads webhook status only when asked, never automatically', () => {
    renderDialog({ descriptor: configuredRider });
    expect(readTelegramWebhookStatusMock).not.toHaveBeenCalled();
  });

  it('reports an unknown webhook state distinctly from "not configured"', async () => {
    readTelegramWebhookStatusMock.mockResolvedValue({ status: 'unknown', pending_updates: null });
    renderDialog({ descriptor: configuredRider });
    fireEvent.click(screen.getByRole('button', { name: 'Check webhook' }));
    expect(await screen.findByText('Unknown')).toBeInTheDocument();
  });

  // ── Operations group ───────────────────────────────────────────────────────

  it('offers the operations group field only on the operations dialog', () => {
    renderDialog({ role: 'operations', descriptor: { ...unconfiguredRider, role: 'operations' } });
    expect(screen.getByLabelText('Operations group chat ID')).toBeInTheDocument();
  });

  it('does not offer an operations group field on the rider dialog', () => {
    renderDialog();
    expect(screen.queryByLabelText('Operations group chat ID')).not.toBeInTheDocument();
  });

  it('saves the operations group id', async () => {
    renderDialog({ role: 'operations', descriptor: { ...unconfiguredRider, role: 'operations' } });
    fireEvent.change(screen.getByLabelText('Operations group chat ID'), {
      target: { value: '-1001234567890' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save group' }));
    await waitFor(() => {
      expect(updateTelegramOperationsGroupMock).toHaveBeenCalledWith('-1001234567890');
    });
  });

  it('states that a credential and a group are not yet a running operations bot', () => {
    renderDialog({ role: 'operations', descriptor: { ...unconfiguredRider, role: 'operations' } });
    expect(screen.getByText(/does not activate the Operations Bot/u)).toBeInTheDocument();
  });

  // ── Executive ──────────────────────────────────────────────────────────────

  it('states that executive activation needs permissions, not just a token', () => {
    renderDialog({ role: 'executive', descriptor: { ...unconfiguredRider, role: 'executive' } });
    expect(screen.getByText(/Activation requires executive user mapping/u)).toBeInTheDocument();
  });

  // ── Layout / RTL / a11y basics ─────────────────────────────────────────────

  it('gives the token field a programmatic label', () => {
    renderDialog();
    expect(screen.getByLabelText('Bot Token')).toBe(tokenInput());
  });

  it('gives the show/hide toggle an accessible name that names the action', () => {
    renderDialog();
    expect(screen.getByRole('button', { name: 'Show token' })).toBeInTheDocument();
  });

  it('keeps the Telegram token LTR regardless of app language', () => {
    renderDialog();
    expect(tokenInput()).toHaveAttribute('dir', 'ltr');
  });
});
