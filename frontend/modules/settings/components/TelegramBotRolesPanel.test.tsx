import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReactAriaRootProvider } from '@app/providers/ReactAriaProvider';
import { LanguageProvider } from '@app/providers/LanguageContext';
import { APP_LANGUAGE_STORAGE_KEY } from '@app/i18n/language';
import type { TelegramBotRolesResult, TelegramConnectionResult } from '@services/telegramService';
import TelegramBotRolesPanel from './TelegramBotRolesPanel';

const {
  getTelegramBotRolesMock,
  testTelegramBotConnectionMock,
  updateTelegramGroupLanguageModeMock,
  toastMock,
} = vi.hoisted(() => ({
  getTelegramBotRolesMock: vi.fn(),
  testTelegramBotConnectionMock: vi.fn(),
  updateTelegramGroupLanguageModeMock: vi.fn(),
  toastMock: vi.fn(),
}));

vi.mock('@services/telegramService', async (importOriginal) => {
  const original = await importOriginal<typeof import('@services/telegramService')>();
  return {
    ...original,
    getTelegramBotRoles: getTelegramBotRolesMock,
    testTelegramBotConnection: testTelegramBotConnectionMock,
    updateTelegramGroupLanguageMode: updateTelegramGroupLanguageModeMock,
  };
});

vi.mock('@shared/hooks/use-toast', () => ({
  useToast: () => ({ toast: toastMock }),
}));

/**
 * The state of the deployment T2a actually ships into: one rider bot carrying the
 * operations group as well, no operations or executive bot, and the multi-bot migration
 * applied. Individual tests override the one field they are about.
 */
const baseStatus: TelegramBotRolesResult = {
  multi_bot_columns_available: true,
  service_enabled: true,
  roles: [
    {
      role: 'rider',
      configured: true,
      status: 'configured',
      missing_requirements: [],
      token_source: 'settings',
      legacy_combined_surfaces: true,
      can_save_token: true,
      token_managed_by_env: false,
    },
    {
      role: 'operations',
      configured: false,
      status: 'not_configured',
      missing_requirements: ['bot_token', 'operations_group'],
      token_source: null,
      legacy_combined_surfaces: false,
      can_save_token: true,
      token_managed_by_env: false,
    },
    {
      role: 'executive',
      configured: false,
      status: 'not_configured',
      missing_requirements: ['bot_token', 'executive_actor_mapping'],
      token_source: null,
      legacy_combined_surfaces: false,
      can_save_token: true,
      token_managed_by_env: false,
    },
  ],
  operations_group: { configured: false, inherits_legacy_admin_group: true },
  group_language: {
    configured_mode: null,
    effective_mode: 'bilingual',
    default_mode: 'bilingual',
    available_modes: ['ar', 'en', 'bilingual'],
  },
  executive: { actor_mapping_configured: false },
};

function statusWith(overrides: Partial<TelegramBotRolesResult>): TelegramBotRolesResult {
  return { ...baseStatus, ...overrides };
}

function renderPanel({ canEdit = true }: { canEdit?: boolean } = {}) {
  return render(
    <MemoryRouter>
      <LanguageProvider>
        <ReactAriaRootProvider>
          <TelegramBotRolesPanel canEdit={canEdit} />
        </ReactAriaRootProvider>
      </LanguageProvider>
    </MemoryRouter>,
  );
}

/** Switches the app language before mount, the way a real session would have. */
function useLanguage(language: 'ar' | 'en') {
  globalThis.localStorage.setItem(APP_LANGUAGE_STORAGE_KEY, language);
}

/**
 * The component's own source.
 *
 * Two invariants below are about what this file may CONTAIN rather than what it renders,
 * because the rendered tree is mostly HeroUI's and scanning it measures the library.
 */
function componentSource(): string {
  return readFileSync(join(__dirname, 'TelegramBotRolesPanel.tsx'), 'utf8');
}

/** The card element for one role, found by the data attribute rather than by text. */
function roleCard(role: 'rider' | 'operations' | 'executive'): HTMLElement {
  const card = document.querySelector(`[data-telegram-role="${role}"]`);
  expect(card).not.toBeNull();
  return card as HTMLElement;
}

describe('TelegramBotRolesPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.localStorage.clear();
    getTelegramBotRolesMock.mockResolvedValue(baseStatus);
    testTelegramBotConnectionMock.mockResolvedValue({
      role: 'rider',
      status: 'ok',
      username: 'wasla_rider_bot',
    } satisfies TelegramConnectionResult);
    updateTelegramGroupLanguageModeMock.mockResolvedValue({ group_language_mode: 'en' });
  });

  // ── The three roles ────────────────────────────────────────────────────────

  it('renders one card for each of the three bot roles', async () => {
    renderPanel();
    await screen.findByText('بوت المندوبين');

    expect(document.querySelectorAll('[data-telegram-role]')).toHaveLength(3);
    expect(roleCard('rider')).toBeInTheDocument();
    expect(roleCard('operations')).toBeInTheDocument();
    expect(roleCard('executive')).toBeInTheDocument();
  });

  it('names and explains every role in Arabic', async () => {
    useLanguage('ar');
    renderPanel();

    expect(await screen.findByText('بوت المندوبين')).toBeInTheDocument();
    expect(screen.getByText('بوت العمليات')).toBeInTheDocument();
    expect(screen.getByText('بوت الإدارة التنفيذية')).toBeInTheDocument();
    expect(screen.getByText(/للوصول الآمن إلى بياناتهم الشخصية/u)).toBeInTheDocument();
  });

  it('names and explains every role in English', async () => {
    useLanguage('en');
    renderPanel();

    expect(await screen.findByText('Rider Bot')).toBeInTheDocument();
    expect(screen.getByText('Operations Bot')).toBeInTheDocument();
    expect(screen.getByText('Executive Bot')).toBeInTheDocument();
    expect(screen.getByText(/securely access their own information/u)).toBeInTheDocument();
    // A key that reached the screen verbatim is the failure i18next prefers over
    // throwing, so it is asserted against directly.
    expect(screen.queryByText(/telegramRiderBot/u)).not.toBeInTheDocument();
  });

  // ── Direction ──────────────────────────────────────────────────────────────

  it('lays the panel out right-to-left in Arabic', async () => {
    useLanguage('ar');
    renderPanel();
    await screen.findByText('بوت المندوبين');

    expect(screen.getByRole('region', { name: 'حالة أدوار بوتات تيليجرام' })).toHaveAttribute('dir', 'rtl');
  });

  it('lays the panel out left-to-right in English', async () => {
    useLanguage('en');
    renderPanel();
    await screen.findByText('Rider Bot');

    expect(screen.getByRole('region', { name: 'Telegram bot role status' })).toHaveAttribute('dir', 'ltr');
  });

  it('never pins a colour, so both themes stay readable', () => {
    const source = componentSource();

    // No raw colour: every surface and every text colour has to come from a design
    // token, or one of the two themes gets a value nobody chose for it.
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/u);
    expect(source).not.toMatch(/\b(?:rgb|rgba|hsl|hsla)\(/u);

    // And not this specific pair. `--warning-foreground` is white in BOTH themes
    // because it is meant for text on a solid amber fill; over a 5%/10% amber tint it
    // is white-on-near-white in light mode. It shipped that way once.
    expect(source).not.toMatch(/text-warning-foreground/u);
    expect(source).not.toMatch(/text-success-foreground/u);
  });

  it('uses no physical direction classes of its own', () => {
    // A source scan, not a DOM scan: HeroUI emits `ml-0`/`ml-1` internally — the app's
    // radio-group.tsx neutralises one on purpose — so reading the rendered markup would
    // measure the library instead of this component. `ps-*` / `me-*` / `text-start` are
    // the logical forms; their physical twins pin one side and break Arabic.
    const source = componentSource();
    expect(source).not.toMatch(/\b(?:pl|pr|ml|mr)-\d/u);
    expect(source).not.toMatch(/\btext-(?:left|right)\b/u);
  });

  // ── Status ─────────────────────────────────────────────────────────────────

  it('shows a configured role as configured, in words and not by colour alone', async () => {
    renderPanel();
    await screen.findByText('بوت المندوبين');

    const rider = roleCard('rider');
    expect(rider).toHaveAttribute('data-telegram-status', 'configured');
    expect(rider).toHaveTextContent('تم الإعداد');
    // The word is present as text, so the state survives greyscale and a screen reader.
    expect(rider.querySelector('svg')).not.toBeNull();
  });

  it('shows an unconfigured role as not configured and lists what it needs', async () => {
    renderPanel();
    await screen.findByText('بوت العمليات');

    const operations = roleCard('operations');
    expect(operations).toHaveAttribute('data-telegram-status', 'not_configured');
    expect(operations).toHaveTextContent('لم يتم الإعداد');
    expect(operations).toHaveTextContent('المتطلبات المتبقية');
    expect(operations).toHaveTextContent('يجب إضافة توكن البوت.');
  });

  it('shows a partially configured role as incomplete rather than as ready', async () => {
    getTelegramBotRolesMock.mockResolvedValue(statusWith({
      roles: baseStatus.roles.map((role) => (role.role === 'operations'
        ? {
          ...role,
          configured: true,
          status: 'configuration_incomplete' as const,
          missing_requirements: ['operations_group' as const],
          token_source: 'env' as const,
        }
        : role)),
    }));
    renderPanel();
    await screen.findByText('بوت العمليات');

    const operations = roleCard('operations');
    expect(operations).toHaveAttribute('data-telegram-status', 'configuration_incomplete');
    expect(operations).toHaveTextContent('الإعداد غير مكتمل');
    expect(operations).toHaveTextContent('يجب تحديد مجموعة العمليات الخاصة بهذا البوت.');
    // Asserted on the attribute, not the text: "لم يتم الإعداد" contains "تم الإعداد"
    // as a substring, so a negative text match here could never fail.
    expect(operations).not.toHaveAttribute('data-telegram-status', 'configured');
    // Where the credential lives is answered; what it is, is not.
    expect(operations).toHaveTextContent('متغيرات بيئة الخادم');
  });

  it('never claims a configured bot is connected', async () => {
    useLanguage('en');
    renderPanel();
    await screen.findByText('Rider Bot');

    expect(roleCard('rider')).toHaveTextContent('Configured');
    // "Connected" would be a claim about Telegram that configuration state cannot make.
    expect(document.body).not.toHaveTextContent(/\bConnected\b/u);
  });

  // ── Migration pending vs. genuinely unconfigured vs. failed ────────────────

  it('reports an unapplied migration as its own state', async () => {
    getTelegramBotRolesMock.mockResolvedValue(statusWith({ multi_bot_columns_available: false }));
    renderPanel();

    expect(await screen.findByText('إعدادات تيليجرام الجديدة لم يتم تفعيلها بعد.')).toBeInTheDocument();
    // The rider bot's credential predates the migration, so what is already known must
    // not be degraded by the pending state.
    expect(roleCard('rider')).toHaveAttribute('data-telegram-status', 'configured');
  });

  it('hides the group language control while the migration is pending, instead of failing on save', async () => {
    getTelegramBotRolesMock.mockResolvedValue(statusWith({ multi_bot_columns_available: false }));
    renderPanel();
    await screen.findByText('بوت العمليات');

    expect(screen.queryByRole('radiogroup', { name: 'لغة رسائل المجموعة' })).not.toBeInTheDocument();
  });

  it('shows a failed request as an error with a retry, never as "not configured"', async () => {
    getTelegramBotRolesMock.mockRejectedValue(new Error('network request failed'));
    renderPanel();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('تعذر تحميل حالة بوتات تيليجرام');
    expect(alert).toHaveTextContent('network request failed');
    // The distinction that matters: an outage misreported as a settings problem sends
    // the operator to change configuration that was never wrong.
    expect(document.body).not.toHaveTextContent('لم يتم الإعداد');
    expect(document.querySelectorAll('[data-telegram-role]')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'إعادة المحاولة' })).toBeInTheDocument();
  });

  it('retries the request when asked', async () => {
    getTelegramBotRolesMock.mockRejectedValueOnce(new Error('network request failed'));
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'إعادة المحاولة' }));

    expect(await screen.findByText('بوت المندوبين')).toBeInTheDocument();
    expect(getTelegramBotRolesMock).toHaveBeenCalledTimes(2);
  });

  it('fetches once per mount', async () => {
    renderPanel();
    await screen.findByText('بوت المندوبين');

    // Regression guard: translating the error message inside the fetch callback put `t`
    // in its dependencies, and `t` changes identity once i18next initialises — so the
    // effect re-ran and every visit to the tab fetched twice.
    expect(getTelegramBotRolesMock).toHaveBeenCalledTimes(1);
  });

  it('announces the loading state rather than showing an empty panel', async () => {
    let release: (value: TelegramBotRolesResult) => void = () => {};
    getTelegramBotRolesMock.mockReturnValue(new Promise<TelegramBotRolesResult>((resolve) => {
      release = resolve;
    }));
    renderPanel();

    expect(screen.getByLabelText('جارٍ تحميل حالة بوتات تيليجرام')).toHaveAttribute('aria-busy', 'true');
    release(baseStatus);
    expect(await screen.findByText('بوت المندوبين')).toBeInTheDocument();
  });

  // ── Secrets ────────────────────────────────────────────────────────────────

  it('renders no token or webhook secret, even if the server sends one', async () => {
    // The guard is about the COMPONENT, so the payload is deliberately poisoned: a
    // future server change that widened the response must not reach the screen through
    // a spread or a generic field renderer.
    getTelegramBotRolesMock.mockResolvedValue({
      ...baseStatus,
      bot_token: '123456789:AAF-real-looking-bot-token',
      webhook_secret: 'deadbeefdeadbeefdeadbeefdeadbeef',
      roles: baseStatus.roles.map((role) => ({
        ...role,
        token: '987654321:another-token',
        webhook_secret: 'cafebabecafebabe',
      })),
    } as unknown as TelegramBotRolesResult);
    renderPanel();
    await screen.findByText('بوت المندوبين');

    const markup = document.body.innerHTML;
    for (const secret of [
      '123456789:AAF-real-looking-bot-token',
      'deadbeefdeadbeefdeadbeefdeadbeef',
      '987654321:another-token',
      'cafebabecafebabe',
    ]) {
      expect(markup).not.toContain(secret);
    }
    // Nor a masked or partial form, which leaks structure and length.
    expect(markup).not.toMatch(/\d{6,}:[A-Za-z0-9_-]{4}/u);
    expect(markup).not.toMatch(/•{4,}|\*{4,}/u);
  });

  it('offers no field for pasting a token into', async () => {
    renderPanel();
    await screen.findByText('بوت المندوبين');

    expect(document.querySelectorAll('input[type="password"]')).toHaveLength(0);
    expect(document.querySelectorAll('input[type="text"], textarea')).toHaveLength(0);
  });

  // ── Operations restrictions ────────────────────────────────────────────────

  it('states the payroll restriction on the Operations card and says where it is enforced', async () => {
    renderPanel();
    await screen.findByText('بوت العمليات');

    const operations = roleCard('operations');
    expect(operations).toHaveTextContent('بيانات الرواتب غير متاحة من خلال بوت العمليات.');
    // Named as server-enforced, so nobody reads the notice as the mechanism.
    expect(operations).toHaveTextContent('يُطبَّق هذا القيد على الخادم.');
    expect(roleCard('rider')).not.toHaveTextContent('بيانات الرواتب غير متاحة');
  });

  it('discloses the legacy admin group fallback instead of presenting it as configured', async () => {
    renderPanel();
    await screen.findByText('بوت العمليات');

    const operations = roleCard('operations');
    expect(operations).toHaveTextContent('لم يتم تحديدها');
    expect(operations).toHaveTextContent(/يرجع النظام حالياً إلى مجموعة الإدارة القديمة/u);
  });

  it('drops the fallback disclosure once a real operations group exists', async () => {
    getTelegramBotRolesMock.mockResolvedValue(statusWith({
      operations_group: { configured: true, inherits_legacy_admin_group: false },
    }));
    renderPanel();
    await screen.findByText('بوت العمليات');

    const operations = roleCard('operations');
    expect(operations).toHaveTextContent('تم تحديدها');
    expect(operations).not.toHaveTextContent(/مجموعة الإدارة القديمة/u);
  });

  it('discloses that the rider bot is still covering the operations group', async () => {
    renderPanel();
    await screen.findByText('بوت المندوبين');

    expect(roleCard('rider')).toHaveTextContent(/يخدم بوت المندوبين حالياً مجموعة العمليات أيضاً/u);
  });

  // ── Executive ──────────────────────────────────────────────────────────────

  it('says the Executive bot needs permissions configured before activation', async () => {
    renderPanel();
    await screen.findByText('بوت الإدارة التنفيذية');

    const executive = roleCard('executive');
    expect(executive).toHaveTextContent('يتطلب إعداد صلاحيات المستخدمين التنفيذيين قبل التفعيل.');
    expect(executive).not.toHaveAttribute('data-telegram-status', 'configured');
  });

  it('still refuses to call the Executive bot ready when it has a token', async () => {
    getTelegramBotRolesMock.mockResolvedValue(statusWith({
      roles: baseStatus.roles.map((role) => (role.role === 'executive'
        ? {
          ...role,
          configured: true,
          status: 'configuration_incomplete' as const,
          missing_requirements: ['executive_actor_mapping' as const],
          token_source: 'settings' as const,
        }
        : role)),
    }));
    renderPanel();
    await screen.findByText('بوت الإدارة التنفيذية');

    expect(roleCard('executive')).toHaveAttribute('data-telegram-status', 'configuration_incomplete');
  });

  // ── Group language ─────────────────────────────────────────────────────────

  it('offers exactly the three supported group language modes', async () => {
    renderPanel();
    await screen.findByText('بوت العمليات');

    const group = screen.getByRole('radiogroup', { name: 'لغة رسائل المجموعة' });
    expect(group).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: 'العربية' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'English' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'العربية والإنجليزية' })).toBeInTheDocument();
  });

  it('shows an unchosen group language as unchosen, naming what is in effect', async () => {
    renderPanel();
    await screen.findByText('بوت العمليات');

    expect(roleCard('operations')).toHaveTextContent(/لم يتم الاختيار/u);
    expect(screen.getAllByRole('radio').every((radio) => !(radio as HTMLInputElement).checked)).toBe(true);
  });

  it('saves a chosen group language', async () => {
    renderPanel();
    await screen.findByText('بوت العمليات');

    fireEvent.click(screen.getByRole('radio', { name: 'English' }));

    await waitFor(() => {
      expect(updateTelegramGroupLanguageModeMock).toHaveBeenCalledWith('en');
    });
    await waitFor(() => {
      expect(roleCard('operations')).not.toHaveTextContent(/لم يتم الاختيار/u);
    });
  });

  it('does not let a read-only operator change the group language', async () => {
    renderPanel({ canEdit: false });
    await screen.findByText('بوت العمليات');

    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).toBeDisabled();
    }
  });

  // ── Connection test ────────────────────────────────────────────────────────

  it('tests a connection by role and reports the bot username on success', async () => {
    renderPanel();
    await screen.findByText('بوت المندوبين');

    fireEvent.click(screen.getByRole('button', { name: 'اختبار الاتصال — بوت المندوبين' }));

    await waitFor(() => {
      // A role, and nothing resembling a credential.
      expect(testTelegramBotConnectionMock).toHaveBeenCalledWith('rider');
    });
    expect(await screen.findByRole('status')).toHaveTextContent('@wasla_rider_bot');
    expect(roleCard('rider')).toHaveTextContent('معرّف البوت');
  });

  it('distinguishes a rejected credential from an unreachable Telegram', async () => {
    testTelegramBotConnectionMock.mockResolvedValue({
      role: 'rider', status: 'unauthorized', username: null,
    } satisfies TelegramConnectionResult);
    renderPanel();
    await screen.findByText('بوت المندوبين');

    fireEvent.click(screen.getByRole('button', { name: 'اختبار الاتصال — بوت المندوبين' }));
    expect(await screen.findByText(/رفض تيليجرام الاعتماد المحفوظ/u)).toBeInTheDocument();

    testTelegramBotConnectionMock.mockResolvedValue({
      role: 'rider', status: 'unreachable', username: null,
    } satisfies TelegramConnectionResult);
    fireEvent.click(screen.getByRole('button', { name: 'اختبار الاتصال — بوت المندوبين' }));
    expect(await screen.findByText(/تعذر الوصول إلى تيليجرام/u)).toBeInTheDocument();
  });

  it('does not offer a connection test for a bot with no credential', async () => {
    renderPanel();
    await screen.findByText('بوت العمليات');

    expect(screen.getByRole('button', { name: 'اختبار الاتصال — بوت العمليات' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'اختبار الاتصال — بوت المندوبين' })).toBeEnabled();
  });

  it('gives a read-only operator no connection test at all', async () => {
    renderPanel({ canEdit: false });
    await screen.findByText('بوت المندوبين');

    expect(screen.queryByRole('button', { name: /اختبار الاتصال/u })).not.toBeInTheDocument();
  });

  it('does not contact Telegram just because the page was opened', async () => {
    renderPanel();
    await screen.findByText('بوت المندوبين');

    expect(testTelegramBotConnectionMock).not.toHaveBeenCalled();
  });

  // ── Layout and service state ───────────────────────────────────────────────

  it('stacks one card per row on mobile and widens to three columns on desktop', async () => {
    renderPanel();
    await screen.findByText('بوت المندوبين');

    const grid = roleCard('rider').closest('div.grid');
    expect(grid).toHaveClass('grid-cols-1');
    expect(grid).toHaveClass('sm:grid-cols-2');
    expect(grid).toHaveClass('xl:grid-cols-3');
  });

  it('says so when the whole Telegram service is switched off', async () => {
    getTelegramBotRolesMock.mockResolvedValue(statusWith({ service_enabled: false }));
    renderPanel();

    expect(await screen.findByText(/خدمة تيليجرام معطّلة حالياً/u)).toBeInTheDocument();
  });

  it('summarises how many of the three bots are configured', async () => {
    renderPanel();

    expect(await screen.findByText('تم إعداد 1 من 3 بوت')).toBeInTheDocument();
  });
});
