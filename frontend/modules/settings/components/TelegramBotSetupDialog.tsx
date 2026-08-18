import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  PlugZap,
  RefreshCw,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@shared/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { useLanguage } from '@app/providers/LanguageContext';
import { getErrorMessage } from '@services/serviceError';
import { useToast } from '@shared/hooks/use-toast';
import {
  readTelegramWebhookStatus,
  saveTelegramBotToken,
  testTelegramBotToken,
  updateTelegramOperationsGroup,
  type TelegramBotRole,
  type TelegramBotRoleDescriptor,
  type TelegramBotRolesResult,
  type TelegramTokenTestResult,
  type TelegramTokenTestStatus,
  type TelegramWebhookResult,
  type TelegramWebhookStatus,
} from '@services/telegramService';

/**
 * The bot setup dialog.
 *
 * ── The one rule this component exists to keep ──────────────────────────────
 *
 * A token goes IN and never comes back. Which means, concretely:
 *
 *  - the field starts empty even for an already-configured bot, because there is nothing
 *    to prefill — the server has no action that returns a stored token, so this is a
 *    property of the API rather than a decision made here;
 *  - the typed value lives in React state and nowhere else. Not localStorage, not the
 *    URL, not a toast, not a log line;
 *  - it is cleared the moment a save succeeds, so it does not sit in memory (or in a
 *    React DevTools tree) after it has served its purpose;
 *  - show/hide reveals only what the operator is typing right now. There is no state in
 *    which a previously saved token could be revealed, because it is never fetched.
 *
 * ── Three statuses that are not one status ──────────────────────────────────
 *
 * A stored credential, a verified connection and a registered webhook are independent,
 * and the dialog shows them as three rows rather than one badge. Collapsing them is how a
 * screen ends up claiming a bot is working because somebody once pasted a token.
 */

interface Props {
  role: TelegramBotRole;
  descriptor: TelegramBotRoleDescriptor;
  /** Read from the same status payload the card renders, so the two cannot disagree. */
  operationsGroupConfigured: boolean;
  multiBotColumnsAvailable: boolean;
  canEdit: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the fresh status after any successful write, so the card updates. */
  onSaved: (status: TelegramBotRolesResult) => void;
}

const ROLE_NAME_KEYS: Record<TelegramBotRole, string> = {
  rider: 'telegramRiderBot',
  operations: 'telegramOperationsBot',
  executive: 'telegramExecutiveBot',
};

const TOKEN_TEST_KEYS: Record<TelegramTokenTestStatus, string> = {
  ok: 'telegramTokenValidUnnamed',
  malformed: 'telegramTokenMalformed',
  unauthorized: 'telegramTokenUnauthorized',
  unreachable: 'telegramTokenUnreachable',
};

const WEBHOOK_KEYS: Record<TelegramWebhookStatus, string> = {
  configured: 'telegramWebhookConfigured',
  not_configured: 'telegramWebhookNotConfigured',
  unknown: 'telegramWebhookUnknown',
};

/** One `label: value` status row. Text carries the state; colour only reinforces it. */
function StatusRow({
  label,
  value,
  tone,
}: { label: string; value: string; tone: 'ok' | 'warn' | 'muted' }) {
  const Icon = tone === 'ok' ? CheckCircle2 : AlertTriangle;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
        {tone !== 'muted' && (
          <Icon
            size={13}
            className={tone === 'ok' ? 'text-success' : 'text-warning'}
            aria-hidden="true"
          />
        )}
        <span>{value}</span>
      </span>
    </div>
  );
}

interface ConnectionStatusPanelProps {
  configured: boolean;
  testResult: TelegramTokenTestResult | null;
  webhook: TelegramWebhookResult | null;
  checkingWebhook: boolean;
  onCheckWebhook: () => void;
}

/**
 * The three independent status rows: credential, connection, webhook.
 *
 * Kept as one small component rather than inlined, because the point they exist to make
 * — that these are three separate facts, not one badge — is easiest to see when they are
 * a self-contained unit rather than three of many branches in one large render.
 */
function TelegramConnectionStatusPanel({
  configured,
  testResult,
  webhook,
  checkingWebhook,
  onCheckWebhook,
}: Readonly<ConnectionStatusPanelProps>) {
  const { t } = useTranslation();

  return (
    <div className="space-y-1.5 rounded-lg border border-border bg-muted/30 p-3">
      <StatusRow
        label={t('telegramCredentialLabel')}
        value={t(configured ? 'telegramCredentialConfigured' : 'telegramCredentialMissing')}
        tone={configured ? 'ok' : 'warn'}
      />
      <StatusRow
        label={t('telegramConnectionLabel')}
        value={t(
          testResult === null
            ? 'telegramConnectionNotTested'
            : testResult.status === 'ok' ? 'telegramConnectionVerified' : 'telegramConnectionFailed',
        )}
        tone={testResult === null ? 'muted' : testResult.status === 'ok' ? 'ok' : 'warn'}
      />
      <StatusRow
        label={t('telegramWebhookLabel')}
        value={webhook === null ? t('telegramWebhookUnknown') : t(WEBHOOK_KEYS[webhook.status])}
        tone={webhook?.status === 'configured' ? 'ok' : 'muted'}
      />
      {webhook !== null && webhook.pending_updates !== null && webhook.pending_updates > 0 && (
        <p className="text-xs text-warning">
          {t('telegramWebhookPending', { count: webhook.pending_updates })}
        </p>
      )}
      {configured && (
        <Button
          variant="outline"
          size="sm"
          className="mt-1 gap-2"
          disabled={checkingWebhook}
          onClick={onCheckWebhook}
        >
          {checkingWebhook
            ? <Loader2 size={13} className="animate-spin" aria-hidden="true" />
            : <RefreshCw size={13} aria-hidden="true" />}
          <span>{t('telegramCheckWebhook')}</span>
        </Button>
      )}
    </div>
  );
}

interface TokenFieldProps {
  role: TelegramBotRole;
  configured: boolean;
  changingToken: boolean;
  tokenFieldOpen: boolean;
  canEdit: boolean;
  blockedByMigration: boolean;
  saving: boolean;
  token: string;
  tokenVisible: boolean;
  testResult: TelegramTokenTestResult | null;
  onStartChangeToken: () => void;
  onTokenChange: (value: string) => void;
  onToggleVisible: () => void;
}

/**
 * The token field, on its own so the parent dialog's branching stays readable.
 *
 * Every rule from the file header lives here rather than in the parent: the field is
 * never prefilled, the typed value never leaves this render as anything but the plain
 * `token` prop, and show/hide only ever reveals what is currently typed.
 */
function TelegramTokenField({
  role,
  configured,
  changingToken,
  tokenFieldOpen,
  canEdit,
  blockedByMigration,
  saving,
  token,
  tokenVisible,
  testResult,
  onStartChangeToken,
  onTokenChange,
  onToggleVisible,
}: Readonly<TokenFieldProps>) {
  const { t } = useTranslation();

  const testMessage = () => {
    if (testResult === null) return null;
    const isOk = testResult.status === 'ok';
    const named = testResult.display_name ?? testResult.username;
    const text = isOk && named !== null
      ? t('telegramTokenValid', { bot: named })
      : t(TOKEN_TEST_KEYS[testResult.status]);
    return (
      <p
        // The outcome of a button the operator just pressed, so `status` — it is announced
        // without interrupting whatever else the screen was saying.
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

  return (
    <div className="space-y-2">
      {configured && !changingToken && (
        <>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t('telegramTokenStoredNotice')}
          </p>
          {canEdit && !blockedByMigration && (
            <Button variant="outline" size="sm" onClick={onStartChangeToken}>
              {t('telegramChangeToken')}
            </Button>
          )}
        </>
      )}

      {tokenFieldOpen && (
        <>
          <Label htmlFor={`telegram-token-${role}`} className="text-xs font-bold">
            {t('telegramBotToken')}
          </Label>
          <div className="flex flex-wrap items-start gap-2">
            <Input
              id={`telegram-token-${role}`}
              // The field is never prefilled: the caller always passes an empty string
              // for an unchanged field, because the server has no action that could
              // fill it.
              value={token}
              onChange={(event) => onTokenChange(event.target.value)}
              // Reveals only what is being typed now. A stored token is not here to
              // reveal.
              type={tokenVisible ? 'text' : 'password'}
              // Keeps the browser from filing this under the user's saved passwords.
              autoComplete="off"
              name={`telegram-bot-token-${role}`}
              // A Telegram token is ASCII, so it reads left-to-right even in Arabic.
              dir="ltr"
              className="min-w-0 flex-1 font-mono text-xs"
              placeholder={t('telegramBotTokenPlaceholder')}
              disabled={!canEdit || blockedByMigration || saving}
              aria-describedby={`telegram-token-help-${role}`}
            />
            <Button
              variant="outline"
              size="sm"
              type="button"
              className="shrink-0"
              // The name says which way it will go, so a screen reader user knows what
              // pressing it does rather than what state they are in.
              aria-label={t(tokenVisible ? 'telegramHideToken' : 'telegramShowToken')}
              onClick={onToggleVisible}
            >
              {tokenVisible
                ? <EyeOff size={14} aria-hidden="true" />
                : <Eye size={14} aria-hidden="true" />}
            </Button>
          </div>
          <p id={`telegram-token-help-${role}`} className="text-xs leading-relaxed text-muted-foreground">
            {t('telegramBotTokenHelper')}
          </p>
          {configured && (
            <p className="text-xs leading-relaxed text-warning">
              {t('telegramReplaceTokenWarning')}
            </p>
          )}
          {testResult === null && token.trim() !== '' && (
            <p className="text-xs text-muted-foreground">{t('telegramTestBeforeSaveHint')}</p>
          )}
          {testMessage()}
        </>
      )}
    </div>
  );
}

export default function TelegramBotSetupDialog({
  role,
  descriptor,
  operationsGroupConfigured,
  multiBotColumnsAvailable,
  canEdit,
  open,
  onOpenChange,
  onSaved,
}: Readonly<Props>) {
  const { t } = useTranslation();
  const { isRTL } = useLanguage();
  const { toast } = useToast();

  const [token, setToken] = useState('');
  const [tokenVisible, setTokenVisible] = useState(false);
  const [changingToken, setChangingToken] = useState(false);
  const [testResult, setTestResult] = useState<TelegramTokenTestResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [webhook, setWebhook] = useState<TelegramWebhookResult | null>(null);
  const [checkingWebhook, setCheckingWebhook] = useState(false);
  const [groupId, setGroupId] = useState('');
  const [savingGroup, setSavingGroup] = useState(false);

  /**
   * Everything typed is dropped when the dialog closes.
   *
   * Not only tidiness: leaving a credential in state means it survives in memory for as
   * long as the settings page is mounted, and reappears if the dialog is reopened.
   */
  useEffect(() => {
    if (open) return;
    setToken('');
    setTokenVisible(false);
    setChangingToken(false);
    setTestResult(null);
    setWebhook(null);
    setGroupId('');
  }, [open]);

  const botName = t(ROLE_NAME_KEYS[role]);
  const blockedByMigration = !descriptor.can_save_token;
  const environmentManaged = descriptor.token_managed_by_env;
  // An already-configured bot needs an explicit "change token" step, so a stray keystroke
  // in an open dialog cannot replace a working credential.
  const tokenFieldOpen = !descriptor.configured || changingToken;
  const canSubmitToken = canEdit && !blockedByMigration && token.trim() !== '' && !saving;

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      setTestResult(await testTelegramBotToken(role, token.trim()));
    } catch (error) {
      // The message comes from the server, which sanitizes it. Never the token.
      toast({
        title: t('telegramTokenSaveFailed'),
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const status = await saveTelegramBotToken(role, token.trim());
      // Cleared before anything else: the value has done its job.
      setToken('');
      setTokenVisible(false);
      setChangingToken(false);
      setTestResult(null);
      onSaved(status);
      toast({ title: t('telegramTokenSaved') });
    } catch (error) {
      toast({
        title: t('telegramTokenSaveFailed'),
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCheckWebhook = async () => {
    setCheckingWebhook(true);
    try {
      setWebhook(await readTelegramWebhookStatus(role));
    } catch (error) {
      toast({
        title: t('telegramWebhookLabel'),
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setCheckingWebhook(false);
    }
  };

  const handleSaveGroup = async () => {
    setSavingGroup(true);
    try {
      onSaved(await updateTelegramOperationsGroup(groupId.trim() === '' ? null : groupId.trim()));
      toast({ title: t('telegramOperationsGroupSaved') });
    } catch (error) {
      toast({
        title: t('telegramOperationsGroupSaveFailed'),
        description: getErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setSavingGroup(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-lg"
        dir={isRTL ? 'rtl' : 'ltr'}
        data-telegram-setup-role={role}
      >
        <DialogHeader>
          <DialogTitle>{t('telegramSetupTitle', { bot: botName })}</DialogTitle>
          <DialogDescription>{t('telegramSetupDescription')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <TelegramConnectionStatusPanel
            configured={descriptor.configured}
            testResult={testResult}
            webhook={webhook}
            checkingWebhook={checkingWebhook}
            onCheckWebhook={() => void handleCheckWebhook()}
          />

          {!canEdit && (
            <p role="note" className="rounded-lg border border-border bg-muted/40 p-2.5 text-xs text-muted-foreground">
              {t('telegramSetupReadOnly')}
            </p>
          )}

          {blockedByMigration && (
            <p
              role="note"
              className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/5 p-2.5 text-xs leading-relaxed text-foreground"
            >
              <ShieldAlert size={14} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
              <span>{t('telegramSaveBlockedByMigration')}</span>
            </p>
          )}

          {environmentManaged && (
            <p
              role="note"
              className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-2.5 text-xs leading-relaxed text-muted-foreground"
            >
              <ShieldAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                {t('telegramTokenManagedByServer')}
                {' '}
                {t('telegramTokenManagedByServerDetail')}
              </span>
            </p>
          )}

          {/* ── Token ── */}
          <TelegramTokenField
            role={role}
            configured={descriptor.configured}
            changingToken={changingToken}
            tokenFieldOpen={tokenFieldOpen}
            canEdit={canEdit}
            blockedByMigration={blockedByMigration}
            saving={saving}
            token={token}
            tokenVisible={tokenVisible}
            testResult={testResult}
            onStartChangeToken={() => setChangingToken(true)}
            onTokenChange={(value) => {
              setToken(value);
              // A previous verdict does not describe the new value.
              setTestResult(null);
            }}
            onToggleVisible={() => setTokenVisible((visible) => !visible)}
          />

          {/* ── Operations group ── */}
          {role === 'operations' && (
            <div className="space-y-2 border-t border-border pt-3">
              <Label htmlFor="telegram-operations-group" className="text-xs font-bold">
                {t('telegramOperationsGroupId')}
              </Label>
              <div className="flex flex-wrap items-start gap-2">
                <Input
                  id="telegram-operations-group"
                  value={groupId}
                  onChange={(event) => setGroupId(event.target.value)}
                  dir="ltr"
                  className="min-w-0 flex-1 font-mono text-xs"
                  placeholder={t('telegramOperationsGroupPlaceholder')}
                  disabled={!canEdit || !multiBotColumnsAvailable || savingGroup}
                  aria-describedby="telegram-operations-group-help"
                />
                <Button
                  variant="outline"
                  size="sm"
                  className="shrink-0 gap-2"
                  disabled={!canEdit || !multiBotColumnsAvailable || savingGroup}
                  onClick={() => void handleSaveGroup()}
                >
                  {savingGroup && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}
                  <span>{t('telegramSaveOperationsGroup')}</span>
                </Button>
              </div>
              <p id="telegram-operations-group-help" className="text-xs leading-relaxed text-muted-foreground">
                {t('telegramOperationsGroupHelper')}
              </p>
              <p className="text-xs text-muted-foreground">
                {t(operationsGroupConfigured
                  ? 'telegramOperationsGroupSelected'
                  : 'telegramOperationsGroupMissing')}
              </p>
              {/* Credential plus group is still not a working bot. Said here so nobody
                  reads a full form as a finished setup. */}
              <p
                role="note"
                className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/5 p-2.5 text-xs leading-relaxed text-foreground"
              >
                <ShieldAlert size={14} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
                <span>{t('telegramOperationsRuntimePending')}</span>
              </p>
            </div>
          )}

          {role === 'executive' && (
            <p
              role="note"
              className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/5 p-2.5 text-xs leading-relaxed text-foreground"
            >
              <ShieldAlert size={14} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
              <span>{t('telegramActivationPendingAuthorization')}</span>
            </p>
          )}
        </div>

        <DialogFooter className="flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            {t('telegramClose')}
          </Button>
          {tokenFieldOpen && descriptor.configured && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setChangingToken(false);
                setToken('');
                setTokenVisible(false);
                setTestResult(null);
              }}
            >
              {t('telegramCancelChangeToken')}
            </Button>
          )}
          {tokenFieldOpen && (
            <>
              <Button
                variant="outline"
                size="sm"
                className="gap-2"
                disabled={!canSubmitToken || testing}
                onClick={() => void handleTest()}
              >
                {testing
                  ? <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  : <PlugZap size={14} aria-hidden="true" />}
                <span>{testing ? t('telegramTestingToken') : t('telegramTestToken')}</span>
              </Button>
              <Button
                size="sm"
                className="gap-2"
                disabled={!canSubmitToken}
                onClick={() => void handleSave()}
              >
                {saving
                  ? <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  : <Save size={14} aria-hidden="true" />}
                <span>{saving ? t('telegramSavingToken') : t('telegramSaveToken')}</span>
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
