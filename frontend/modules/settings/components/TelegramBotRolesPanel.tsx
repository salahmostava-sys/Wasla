import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  Briefcase,
  CheckCircle2,
  CircleSlash,
  Loader2,
  PlugZap,
  RefreshCw,
  Settings2,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@shared/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@shared/components/ui/card';
import { RadioGroup, RadioGroupItem } from '@shared/components/ui/radio-group';
import { Skeleton } from '@shared/components/ui/skeleton';
import { useLanguage } from '@app/providers/LanguageContext';
import { getErrorMessage } from '@services/serviceError';
import {
  getTelegramBotRoles,
  testTelegramBotConnection,
  updateTelegramGroupLanguageMode,
  type TelegramBotRole,
  type TelegramBotRoleDescriptor,
  type TelegramBotRolesResult,
  type TelegramConnectionResult,
  type TelegramConnectionStatus,
  type TelegramGroupLanguageMode,
  type TelegramRoleRequirement,
  type TelegramRoleStatus,
} from '@services/telegramService';
import { useToast } from '@shared/hooks/use-toast';
import TelegramBotSetupDialog from '@modules/settings/components/TelegramBotSetupDialog';

/**
 * The Telegram bot roles surface.
 *
 * ── What this screen is for ─────────────────────────────────────────────────
 *
 * Wasla runs three Telegram experiences from one codebase, and until now the only way
 * to find that out was to read the source. This is where an operator learns that the
 * three roles exist, which of them is actually configured, and what each one is still
 * waiting on — without opening a database, an environment file or a log.
 *
 * ── What it deliberately does not claim ─────────────────────────────────────
 *
 * "Configured" is never rendered as "connected". Configuration state says a credential
 * exists; it says nothing about whether Telegram accepts it. Only the connection test
 * can, so that is a separate action with its own separately-worded result, and it is
 * never run on mount — a management screen that reaches out to Telegram just by being
 * opened is a screen that fails when Telegram does.
 *
 * The Executive card shows no readiness at all, because the executive actor mapping is
 * not implemented and the runtime fails closed. The Operations card shows the payroll
 * restriction as information and labels it as server-enforced, so nobody reads the
 * notice as the mechanism.
 *
 * ── The states that are easy to conflate ────────────────────────────────────
 *
 * Three different things would all look like "nothing here" if they were not kept
 * apart, and each needs a different action from the reader:
 *
 *   - the request failed          → an error, with a retry
 *   - the migration is pending    → the new columns are not on this database yet
 *   - nothing has been configured → a token needs adding
 *
 * They are separate branches below for that reason.
 */

interface Props {
  canEdit: boolean;
  /** Called after a bot's settings are saved, so the page can refresh what depends on them. */
  onSaved?: () => void;
}

type RoleMeta = {
  nameKey: string;
  purposeKey: string;
  icon: typeof Bike;
};

/** Ordered by the server, which orders by escalating trust. Meta is looked up by role. */
const ROLE_META: Record<TelegramBotRole, RoleMeta> = {
  rider: { nameKey: 'telegramRiderBot', purposeKey: 'telegramRiderBotPurpose', icon: Bike },
  operations: { nameKey: 'telegramOperationsBot', purposeKey: 'telegramOperationsBotPurpose', icon: Users },
  executive: { nameKey: 'telegramExecutiveBot', purposeKey: 'telegramExecutiveBotPurpose', icon: Briefcase },
};

const REQUIREMENT_KEYS: Record<TelegramRoleRequirement, string> = {
  bot_token: 'telegramRequirementBotToken',
  operations_group: 'telegramRequirementOperationsGroup',
  executive_actor_mapping: 'telegramRequirementExecutiveMapping',
};

const CONNECTION_KEYS: Record<TelegramConnectionStatus, string> = {
  ok: 'telegramConnectionOk',
  not_configured: 'telegramConnectionNotConfigured',
  unauthorized: 'telegramConnectionUnauthorized',
  unreachable: 'telegramConnectionUnreachable',
};

const GROUP_LANGUAGE_KEYS: Record<TelegramGroupLanguageMode, string> = {
  ar: 'languageArabic',
  en: 'languageEnglish',
  bilingual: 'telegramGroupLanguageBilingual',
};

/**
 * How each status looks and reads.
 *
 * An icon AND a word for every state, never colour alone: the three statuses are
 * green/amber/grey, which is exactly the distinction a red-green colour-blind reader
 * loses and a monochrome print drops entirely.
 *
 * Tone is carried by the background tint and the icon; the LABEL is `text-foreground`
 * rather than `text-success`/`text-warning`. That is a contrast decision, not a
 * stylistic one: `--warning` is a mid amber and `--success` a mid green, and neither
 * clears 4.5:1 against its own 10% tint at this 12px size — in light mode especially.
 * The icon can carry the accent colour because it is not the thing being read.
 */
const STATUS_PRESENTATION: Record<TelegramRoleStatus, {
  labelKey: string;
  icon: typeof CheckCircle2;
  className: string;
  iconClassName: string;
}> = {
  configured: {
    labelKey: 'telegramStatusConfigured',
    icon: CheckCircle2,
    className: 'bg-success/10 text-foreground',
    iconClassName: 'text-success',
  },
  configuration_incomplete: {
    labelKey: 'telegramStatusIncomplete',
    icon: AlertTriangle,
    className: 'bg-warning/10 text-foreground',
    iconClassName: 'text-warning',
  },
  not_configured: {
    labelKey: 'telegramStatusNotConfigured',
    icon: CircleSlash,
    className: 'bg-muted text-muted-foreground',
    iconClassName: 'text-muted-foreground',
  },
};

const SKELETON_KEYS = ['role-1', 'role-2', 'role-3'] as const;

/** One `label: value` row of safe configuration detail. */
function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-semibold text-foreground">{value}</dd>
    </div>
  );
}

/**
 * A notice inside a card.
 *
 * `role="note"` rather than `role="alert"`: none of these appear in response to
 * something the reader just did, and an alert interrupts a screen reader mid-sentence
 * to announce text that was there before they arrived.
 *
 * The warning tone reads in `text-foreground` for the same reason as the status pill:
 * `--warning-foreground` is white in BOTH themes because it is meant for text on a
 * SOLID amber fill, and on this 5% tint it would be white-on-near-white in light mode.
 */
function CardNotice({
  tone,
  children,
}: { tone: 'warning' | 'info'; children: React.ReactNode }) {
  const isWarning = tone === 'warning';
  return (
    <p
      role="note"
      className={`flex items-start gap-2 rounded-lg border p-2.5 text-xs leading-relaxed ${
        isWarning
          ? 'border-warning/40 bg-warning/5 text-foreground'
          : 'border-border bg-muted/40 text-muted-foreground'
      }`}
    >
      <ShieldAlert
        size={14}
        className={`mt-0.5 shrink-0 ${isWarning ? 'text-warning' : ''}`}
        aria-hidden="true"
      />
      <span>{children}</span>
    </p>
  );
}

export default function TelegramBotRolesPanel({ canEdit, onSaved }: Readonly<Props>) {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const { toast } = useToast();

  const [status, setStatus] = useState<TelegramBotRolesResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [testingRole, setTestingRole] = useState<TelegramBotRole | null>(null);
  const [connections, setConnections] = useState<Partial<Record<TelegramBotRole, TelegramConnectionResult>>>({});
  const [savingLanguage, setSavingLanguage] = useState(false);
  // Which role's setup dialog is open, or null. One at a time: the dialog is modal, and a
  // single value makes it impossible to have two open with two token fields in memory.
  const [setupRole, setSetupRole] = useState<TelegramBotRole | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setStatus(await getTelegramBotRoles());
    } catch (error) {
      // Kept as its own state rather than folded into an empty result: a failed request
      // and an unconfigured bot need different actions from the reader, and showing the
      // second for the first is how an outage gets misdiagnosed as a settings problem.
      //
      // The message is stored raw and translated at render. Translating it here would
      // put `t` in this callback's dependencies, and `t` changes identity when i18next
      // finishes initialising — which re-ran the effect below and fetched twice on
      // every mount.
      setLoadError(getErrorMessage(error));
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * Applies the status a write returned.
   *
   * The save actions return the same payload as `get_bot_roles`, so the card updates from
   * the server's own view rather than from a guess about what the write did — which is why
   * a saved token immediately shows as configured without a refetch.
   */
  const handleSaved = (next: TelegramBotRolesResult) => {
    setStatus(next);
    // A stale connection verdict would now describe a credential that has been replaced.
    setConnections({});
    onSaved?.();
  };

  const handleTestConnection = async (role: TelegramBotRole) => {
    setTestingRole(role);
    try {
      const result = await testTelegramBotConnection(role);
      setConnections((current) => ({ ...current, [role]: result }));
    } catch (error) {
      toast({
        title: t('telegramBotRolesLoadFailed'),
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setTestingRole(null);
    }
  };

  const handleGroupLanguageChange = async (mode: string) => {
    setSavingLanguage(true);
    try {
      const saved = await updateTelegramGroupLanguageMode(mode as TelegramGroupLanguageMode);
      setStatus((current) => (current === null ? current : {
        ...current,
        group_language: {
          ...current.group_language,
          configured_mode: saved.group_language_mode,
          effective_mode: saved.group_language_mode ?? current.group_language.default_mode,
        },
      }));
      toast({ title: t('telegramGroupLanguageSaved') });
    } catch (error) {
      toast({
        title: t('telegramGroupLanguageSaveFailed'),
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setSavingLanguage(false);
    }
  };

  if (loading) {
    return (
      <div
        className="space-y-4"
        aria-busy="true"
        aria-label={t('telegramBotRolesLoading')}
        dir={isRTL ? 'rtl' : 'ltr'}
      >
        <Skeleton className="h-16 w-full rounded-xl" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {SKELETON_KEYS.map((key) => <Skeleton key={key} className="h-64 rounded-xl" />)}
        </div>
      </div>
    );
  }

  if (loadError !== null || status === null) {
    return (
      <div
        role="alert"
        className="space-y-3 rounded-xl border border-destructive/40 bg-destructive/5 p-5 text-start"
        dir={isRTL ? 'rtl' : 'ltr'}
      >
        <p className="flex items-start gap-2 text-sm font-semibold text-destructive">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{t('telegramBotRolesLoadFailed')}</span>
        </p>
        {loadError !== null && loadError !== '' && (
          <p className="text-xs leading-relaxed text-muted-foreground">{loadError}</p>
        )}
        <Button variant="outline" size="sm" className="gap-2" onClick={() => void load()}>
          <RefreshCw size={14} aria-hidden="true" />
          <span>{t('retry')}</span>
        </Button>
      </div>
    );
  }

  const configuredCount = status.roles.filter((role) => role.configured).length;
  const groupLanguage = status.group_language;
  const effectiveLanguageLabel = t(GROUP_LANGUAGE_KEYS[groupLanguage.effective_mode]);

  const renderConnectionResult = (role: TelegramBotRole) => {
    const result = connections[role];
    if (result === undefined) return null;
    const isOk = result.status === 'ok';
    const text = isOk && result.username !== null
      ? t('telegramConnectionOkNamed', { username: result.username })
      : t(CONNECTION_KEYS[result.status]);

    return (
      <p
        // `status`, not `alert`: this is the outcome of a button the reader just pressed,
        // so it should be announced without interrupting anything else.
        role="status"
        className={`flex items-start gap-2 text-xs font-semibold ${isOk ? 'text-success' : 'text-destructive'}`}
      >
        {isOk
          ? <CheckCircle2 size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          : <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />}
        <span>{text}</span>
      </p>
    );
  };

  const renderRoleCard = (descriptor: TelegramBotRoleDescriptor) => {
    const meta = ROLE_META[descriptor.role];
    const presentation = STATUS_PRESENTATION[descriptor.status];
    const StatusIcon = presentation.icon;
    const RoleIcon = meta.icon;
    const headingId = `telegram-bot-role-${descriptor.role}`;
    const isTesting = testingRole === descriptor.role;
    const botName = t(meta.nameKey);

    return (
      <Card
        key={descriptor.role}
        // A group with an accessible name, so a screen reader announces which bot the
        // status and the button belong to instead of reading three identical cards.
        role="group"
        aria-labelledby={headingId}
        data-telegram-role={descriptor.role}
        data-telegram-status={descriptor.status}
        className="flex flex-col"
      >
        <CardHeader className="gap-2">
          <div className="flex w-full min-w-0 items-start gap-3">
            <span
              className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
              aria-hidden="true"
            >
              <RoleIcon size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <CardTitle id={headingId} className="text-sm">{botName}</CardTitle>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {t(meta.purposeKey)}
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 self-start rounded-full px-2.5 py-1 text-xs font-bold ${presentation.className}`}
          >
            <StatusIcon size={13} className={presentation.iconClassName} aria-hidden="true" />
            <span>{t(presentation.labelKey)}</span>
          </span>
        </CardHeader>

        <CardContent className="flex flex-1 flex-col gap-3">
          <dl className="space-y-1.5">
            {descriptor.token_source !== null && (
              <DetailRow
                label={t('telegramCredentialSource')}
                value={t(descriptor.token_source === 'env'
                  ? 'telegramCredentialSourceEnv'
                  : 'telegramCredentialSourceSettings')}
              />
            )}
            {descriptor.role === 'operations' && (
              <DetailRow
                label={t('telegramOperationsGroupLabel')}
                value={t(status.operations_group.configured
                  ? 'telegramOperationsGroupSelected'
                  : 'telegramOperationsGroupMissing')}
              />
            )}
            {connections[descriptor.role]?.username != null && (
              <DetailRow
                label={t('telegramBotUsername')}
                value={`@${connections[descriptor.role]?.username}`}
              />
            )}
          </dl>

          {descriptor.missing_requirements.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-foreground">{t('telegramRequirementsTitle')}</p>
              <ul className="list-disc space-y-0.5 ps-4">
                {descriptor.missing_requirements.map((requirement) => (
                  <li key={requirement} className="text-xs leading-relaxed text-muted-foreground">
                    {t(REQUIREMENT_KEYS[requirement])}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {descriptor.role === 'rider' && descriptor.legacy_combined_surfaces && (
            <CardNotice tone="info">{t('telegramCombinedSurfacesNotice')}</CardNotice>
          )}

          {descriptor.role === 'operations' && (
            <>
              <CardNotice tone="warning">
                {t('telegramPayrollRestriction')}
                {' '}
                <span className="font-normal opacity-80">{t('telegramRestrictionEnforcedServerSide')}</span>
              </CardNotice>
              {status.operations_group.inherits_legacy_admin_group && (
                <CardNotice tone="info">{t('telegramOperationsGroupLegacyNotice')}</CardNotice>
              )}
              {status.multi_bot_columns_available && (
                <fieldset className="space-y-1.5 border-0 p-0">
                  <legend className="text-xs font-semibold text-foreground">
                    {t('telegramGroupLanguage')}
                  </legend>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {t('telegramGroupLanguageHint')}
                  </p>
                  <RadioGroup
                    className="gap-1.5"
                    aria-label={t('telegramGroupLanguage')}
                    value={groupLanguage.configured_mode ?? ''}
                    isDisabled={!canEdit || savingLanguage}
                    onValueChange={(mode) => void handleGroupLanguageChange(mode)}
                  >
                    {groupLanguage.available_modes.map((mode) => (
                      <RadioGroupItem key={mode} value={mode} className="text-xs">
                        {t(GROUP_LANGUAGE_KEYS[mode])}
                      </RadioGroupItem>
                    ))}
                  </RadioGroup>
                  {groupLanguage.configured_mode === null && (
                    <p className="text-xs text-muted-foreground">
                      {t('telegramGroupLanguageNotChosen', { mode: effectiveLanguageLabel })}
                    </p>
                  )}
                </fieldset>
              )}
            </>
          )}

          {descriptor.role === 'executive' && !status.executive.actor_mapping_configured && (
            <CardNotice tone="warning">{t('telegramRequirementExecutiveMapping')}</CardNotice>
          )}

          <div className="mt-auto space-y-2 pt-1">
            {renderConnectionResult(descriptor.role)}
            {canEdit && (
              <Button
                variant="outline"
                size="sm"
                className="w-full gap-2"
                // The credential is the server's; the button only names a role. Disabled
                // for an unconfigured bot because there is nothing to test.
                disabled={isTesting || !descriptor.configured}
                aria-label={t('telegramTestConnectionFor', { bot: botName })}
                onClick={() => void handleTestConnection(descriptor.role)}
              >
                {isTesting
                  ? <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  : <PlugZap size={14} aria-hidden="true" />}
                <span>{isTesting ? t('telegramTestingConnection') : t('telegramTestConnection')}</span>
              </Button>
            )}
            {/* Rendered for viewers too: the dialog is where the three statuses and the
                outstanding requirements are explained, and a viewer may legitimately need
                to read them. It disables every control for them rather than hiding. */}
            <Button
              variant="outline"
              size="sm"
              className="w-full gap-2"
              aria-label={t('telegramConfigureBotFor', { bot: botName })}
              onClick={() => setSetupRole(descriptor.role)}
            >
              <Settings2 size={14} aria-hidden="true" />
              <span>{t(descriptor.configured ? 'telegramBotSettings' : 'telegramConfigureBot')}</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <section
      className="space-y-4"
      aria-label={t('telegramBotRolesRegion')}
      dir={isRTL ? 'rtl' : 'ltr'}
    >
      <div className="flex flex-col gap-1 text-start">
        <h3 className="text-sm font-bold text-foreground">{t('telegramBotRolesTitle')}</h3>
        <p className="text-xs text-muted-foreground">
          {t('telegramBotRolesSummary', { configured: configuredCount, total: status.roles.length })}
        </p>
      </div>

      {!status.multi_bot_columns_available && (
        <div
          // `status`, not `alert`: it describes how the deployment stands, not something
          // that just went wrong.
          role="status"
          className="space-y-1 rounded-xl border border-warning/40 bg-warning/5 p-4 text-start"
        >
          <p className="flex items-start gap-2 text-sm font-semibold text-foreground">
            <AlertTriangle size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
            <span>{t('telegramMigrationPendingTitle')}</span>
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t('telegramMigrationPendingBody')}
          </p>
        </div>
      )}

      {!status.service_enabled && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-xl border border-border bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground"
        >
          <CircleSlash size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{t('telegramServiceDisabledNotice')}</span>
        </p>
      )}

      {/* Mobile one per row, tablet two, desktop three. No fixed widths anywhere, so
          nothing can push the page into a horizontal scroll at 320px. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {status.roles.map(renderRoleCard)}
      </div>

      {/* One dialog for whichever role is open, rather than one per card: three mounted
          dialogs would mean three token fields holding state at once. */}
      {setupRole !== null && (() => {
        const descriptor = status.roles.find((entry) => entry.role === setupRole);
        if (descriptor === undefined) return null;
        return (
          <TelegramBotSetupDialog
            role={setupRole}
            descriptor={descriptor}
            operationsGroupConfigured={status.operations_group.configured}
            multiBotColumnsAvailable={status.multi_bot_columns_available}
            canEdit={canEdit}
            open
            onOpenChange={(isOpen) => { if (!isOpen) setSetupRole(null); }}
            onSaved={handleSaved}
          />
        );
      })()}
    </section>
  );
}
