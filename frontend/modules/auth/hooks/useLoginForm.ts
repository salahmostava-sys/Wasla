import { useState, useEffect, useRef, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useAuth } from '@app/providers/AuthContext';
import { settingsHubService } from '@services/settingsHubService';
import { loadRememberedEmail, persistRememberedEmail } from '@shared/lib/loginRememberStorage';
import { logError } from '@shared/lib/logger';
import { getLoginDestination } from '@modules/auth/lib/loginDestination';

export interface SystemSettings {
  project_name_ar: string;
  project_name_en: string;
  project_subtitle_ar: string;
  project_subtitle_en: string;
  logo_url: string | null;
  updated_at?: string | null;
}

/**
 * Supabase reports this one in Arabic from a database trigger, not as an auth
 * error code, so it is matched on text rather than on a code like the others.
 */
const DEACTIVATED_LOGIN_MESSAGE = 'هذا الحساب معطّل. تواصل مع المسؤول.';

/**
 * Turns a raw auth error into something a rider coordinator can act on.
 * Unknown details stay in the error log rather than the user-facing alert.
 */
export function getFriendlyLoginErrorMessage(message: string, t: TFunction, code?: string): string {
  const normalized = message.toLowerCase();

  if (
    code === 'account_disabled'
    || message === DEACTIVATED_LOGIN_MESSAGE
    || normalized.includes('معط')
    || normalized.includes('disabled')
    || normalized.includes('deactivated')
  ) {
    return t('loginAccountDisabled');
  }
  if (message === t('loginActionFailed')) {
    return message;
  }
  if (normalized.includes('invalid login credentials')) {
    return t('loginInvalidCredentials');
  }
  if (
    normalized.includes('rate limit') ||
    normalized.includes('too many requests') ||
    normalized.includes('over_email_send_rate_limit') ||
    normalized.includes('429')
  ) {
    return t('loginRateLimited');
  }
  if (
    code === 'timeout' ||
    normalized.includes(':timeout') ||
    normalized.includes('timed out') ||
    normalized.includes('timeout') ||
    normalized.includes('failed to fetch') ||
    normalized.includes('fetch failed') ||
    normalized.includes('network') ||
    normalized.includes('مهلة')
  ) {
    return t('loginNetworkError');
  }
  if (
    normalized.includes('email not confirmed') ||
    normalized.includes('email_not_confirmed')
  ) {
    return t('loginEmailNotConfirmed');
  }
  return t('loginUnexpectedError');
}

async function fetchSettingsSafely(setSettings: (s: SystemSettings) => void) {
  try {
    const data = await settingsHubService.getPublicSystemSettings();
    if (!data) return;
    setSettings({
      project_name_ar: data.project_name_ar ?? '',
      project_name_en: data.project_name_en ?? '',
      project_subtitle_ar: data.project_subtitle_ar ?? '',
      project_subtitle_en: data.project_subtitle_en ?? '',
      logo_url: data.logo_url ?? null,
      updated_at: (data as { updated_at?: string | null }).updated_at ?? null,
    });
  } catch (err) {
    // Branding is cosmetic — a failure here must never block signing in.
    logError('[Login] getSystemSettings failed', err);
  }
}

async function fetchRememberedEmailSafely(
  setRememberMe: (val: boolean) => void,
  setEmail: (val: string) => void,
  getCancelled: () => boolean
) {
  try {
    const { email: storedEmail, remember } = await loadRememberedEmail();
    if (getCancelled()) return;
    setRememberMe(remember);
    if (storedEmail) setEmail(storedEmail);
  } catch (e) {
    logError('[Login] loadRememberedEmail failed', e);
  }
}

/** Everything the login screen needs: credentials state, branding, and submission. */
export function useLoginForm() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { t, i18n } = useTranslation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [credentialsInvalid, setCredentialsInvalid] = useState(false);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [capsLock, setCapsLock] = useState(false);
  const credentialsVersion = useRef(0);

  useEffect(() => {
    fetchSettingsSafely(setSettings);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchRememberedEmailSafely(setRememberMe, setEmail, () => cancelled);
    return () => { cancelled = true; };
  }, []);

  const handleLogin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoginError('');
    setCredentialsInvalid(false);
    if (!email || !password) return;

    setLoading(true);
    const submittedVersion = credentialsVersion.current;
    let error: { message: string; code?: string } | null;
    try {
      const res = await signIn(email, password);
      error = res.error;
    } catch (err) {
      logError('[Login] signIn threw', err);
      error = { message: t('loginActionFailed') };
    } finally {
      setLoading(false);
    }

    if (error) {
      if (submittedVersion !== credentialsVersion.current) return;
      setLoginError(getFriendlyLoginErrorMessage(error.message, t, error.code));
      setCredentialsInvalid(error.message.toLowerCase().includes('invalid login credentials'));
      return;
    }
    try {
      await persistRememberedEmail(email.trim(), rememberMe);
    } catch (e) {
      // The session is already valid; failing to remember the address is not
      // a reason to hold the user on the login screen.
      logError('[Login] persist failed', e);
    }
    navigate(getLoginDestination(location.state), { replace: true });
  };

  const isRtl = i18n.language === 'ar';
  const projectName = (isRtl ? settings?.project_name_ar : settings?.project_name_en) || t('appName');
  const projectSubtitle = (isRtl ? settings?.project_subtitle_ar : settings?.project_subtitle_en) || t('appSubtitle');

  return {
    email, setEmail: (value: string) => {
      credentialsVersion.current += 1;
      setEmail(value);
      setLoginError('');
      setCredentialsInvalid(false);
    },
    password, setPassword: (value: string) => {
      credentialsVersion.current += 1;
      setPassword(value);
      setLoginError('');
      setCredentialsInvalid(false);
    },
    showPw, setShowPw,
    rememberMe, setRememberMe,
    loading, loginError, credentialsInvalid,
    settings, capsLock, setCapsLock,
    handleLogin,
    isRtl, projectName, projectSubtitle,
  };
}
