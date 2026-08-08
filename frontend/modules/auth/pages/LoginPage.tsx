import { useState, useEffect, type Dispatch, type FormEvent, type SetStateAction, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@app/providers/AuthContext';
import { ThemeToggle } from '@shared/components/ThemeToggle';
import { LanguageToggle } from '@shared/components/LanguageToggle';
import { Loader2, Eye, EyeOff } from 'lucide-react';
import { dashboardService } from '@services/dashboardService';
import { loadRememberedEmail, persistRememberedEmail } from '@shared/lib/loginRememberStorage';
import { logError } from '@shared/lib/logger';
import { brandLogoSrc } from '@shared/lib/brandLogo';
import { Checkbox } from '@shared/components/ui/checkbox';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';

interface SystemSettings {
  project_name_ar: string;
  project_name_en: string;
  project_subtitle_ar: string;
  project_subtitle_en: string;
  logo_url: string | null;
  updated_at?: string | null;
}

const DEACTIVATED_LOGIN_MESSAGE = 'هذا الحساب معطّل. تواصل مع المسؤول.';

function getFriendlyLoginErrorMessage(message: string, t: TFunction): string {
  const normalized = message.toLowerCase();

  if (message === DEACTIVATED_LOGIN_MESSAGE || normalized.includes('معط')) {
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
    normalized.includes(':timeout') ||
    normalized.includes('timed out') ||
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
  return t('loginUnexpectedError', { message });
}

function useFeatures(t: TFunction) {
  return useMemo(() => [
    { icon: 'dashboard_customize', title: t('feature1Title'), desc: t('feature1Desc') },
    { icon: 'local_shipping', title: t('feature2Title'), desc: t('feature2Desc') },
    { icon: 'analytics', title: t('feature3Title'), desc: t('feature3Desc') },
    { icon: 'security', title: t('feature4Title'), desc: t('feature4Desc') },
  ], [t]);
}

async function fetchSettingsSafely(setSettings: (s: SystemSettings) => void) {
  try {
    const data = await dashboardService.getSystemSettings();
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

interface LoginActionParams {
  email: string;
  password: string;
  rememberMe: boolean;
  signIn: (e: string, p: string) => Promise<{ error: { message: string } | null }>;
  setLoading: (l: boolean) => void;
  setLoginError: (err: string) => void;
  navigate: (path: string, opts?: { replace?: boolean }) => void;
  t: TFunction;
}

async function performLoginAction({
  email,
  password,
  rememberMe,
  signIn,
  setLoading,
  setLoginError,
  navigate,
  t,
}: LoginActionParams) {
  setLoading(true);
  let error: { message: string } | null;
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
    setLoginError(getFriendlyLoginErrorMessage(error.message, t));
  } else {
    try { await persistRememberedEmail(email.trim(), rememberMe); } catch (e) { logError('[Login] persist failed', e); }
    navigate('/', { replace: true });
  }
}

function useLoginLogic() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const { t } = useTranslation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [capsLock, setCapsLock] = useState(false);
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
    if (!email || !password) return;
    await performLoginAction({ email, password, rememberMe, signIn, setLoading, setLoginError, navigate, t });
  };

  return {
    email, setEmail, password, setPassword, showPw, setShowPw, rememberMe, setRememberMe,
    loading, loginError, settings, capsLock, setCapsLock, handleLogin
  };
}

function LoginBrandingPanel({
  settings,
  projectName,
  projectSubtitle,
}: Readonly<{
  settings: SystemSettings | null;
  projectName: string;
  projectSubtitle: string;
}>) {
  const { t } = useTranslation();
  const features = useFeatures(t);

  return (
    <section
      className="hidden lg:flex lg:w-[52%] relative flex-col justify-between overflow-hidden px-12 py-10 xl:px-16 xl:py-12 select-none"
      style={{
        background: 'radial-gradient(circle at 15% 15%, rgba(255, 255, 255, 0.12) 0%, transparent 45%), radial-gradient(circle at 85% 85%, rgba(0, 0, 0, 0.22) 0%, transparent 50%), var(--ds-primary)',
      }}
    >
      {/* Decorative ambient blurred lighting elements */}
      <div className="absolute top-10 inset-inline-end-10 w-80 h-80 bg-white/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-20 inset-inline-start-10 w-96 h-96 bg-black/20 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10">
        <div className="flex items-center gap-4 mb-6">
          {settings?.logo_url ? (
            <span className="w-20 h-20 overflow-hidden bg-white/95 backdrop-blur-md ring-2 ring-white/40 shadow-xl rounded-2xl flex items-center justify-center shrink-0 transition-transform duration-300 hover:scale-105">
              <img
                src={brandLogoSrc(settings.logo_url, settings.updated_at)}
                alt={projectName}
                className="h-full w-full object-contain p-1.5"
                width={80}
                height={80}
              />
            </span>
          ) : (
            <div className="w-20 h-20 bg-white/15 backdrop-blur-md flex items-center justify-center ring-2 ring-white/30 shadow-xl relative rounded-2xl shrink-0 transition-transform duration-300 hover:scale-105">
              <span className="material-symbols-outlined text-5xl text-white" style={{ fontVariationSettings: "'FILL' 1" }} aria-hidden>local_shipping</span>
              <span className="absolute -top-1 inset-inline-end-0 w-4 h-4 bg-emerald-400 rounded-full ring-2 ring-white/40 animate-pulse" />
            </div>
          )}
          <div className="min-w-0">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/20 text-white text-xs font-semibold mb-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span>{t('appName')}</span>
            </div>
            <h1 className="text-2xl xl:text-3xl font-black text-white leading-tight max-w-lg tracking-tight">{projectName}</h1>
            <p className="text-white/90 text-sm mt-1 truncate max-w-md font-medium">{projectSubtitle}</p>
          </div>
        </div>
        <p className="text-white/90 text-lg max-w-xl leading-relaxed font-normal">
          {t('systemSubtitleDesc')}
        </p>
      </div>

      <div className="relative z-10 grid grid-cols-2 gap-3.5 my-6">
        {features.map((f) => (
          <div
            key={f.icon}
            className="group min-h-[124px] bg-white/[0.08] hover:bg-white/[0.14] backdrop-blur-md border border-white/15 hover:border-white/30 p-4 rounded-2xl flex flex-col gap-2.5 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl shadow-black/10 cursor-default"
          >
            <div className="w-9 h-9 rounded-xl bg-white/15 backdrop-blur-sm flex items-center justify-center group-hover:bg-white/25 transition-colors shadow-inner">
              <span className="material-symbols-outlined text-white text-xl" aria-hidden>{f.icon}</span>
            </div>
            <div>
              <h3 className="text-white font-bold text-base leading-snug">{f.title}</h3>
              <p className="text-white/85 text-xs mt-1 leading-relaxed">{f.desc}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="relative z-10 pt-3 border-t border-white/20 flex justify-between items-center text-white/80 text-xs">
        <p className="text-start font-medium">
          {`© ${new Date().getFullYear()} ${projectName}`}
        </p>
        <p className="text-start opacity-75 font-normal">
          {`${t('poweredBy')} ${t('appName')}`}
        </p>
      </div>
    </section>
  );
}

type LoginFormSectionProps = Readonly<{
  email: string;
  setEmail: (v: string) => void;
  password: string;
  setPassword: (v: string) => void;
  showPw: boolean;
  setShowPw: Dispatch<SetStateAction<boolean>>;
  rememberMe: boolean;
  setRememberMe: Dispatch<SetStateAction<boolean>>;
  loading: boolean;
  loginError: string;
  settings: SystemSettings | null;
  capsLock: boolean;
  setCapsLock: (v: boolean) => void;
  handleLogin: (e: FormEvent<HTMLFormElement>) => Promise<void>;
  projectName: string;
  projectSubtitle: string;
}>;

function PasswordField({ password, setPassword, showPw, setShowPw, capsLock, setCapsLock, loginError }: Readonly<{
  password: string; setPassword: (v: string) => void; showPw: boolean; setShowPw: Dispatch<SetStateAction<boolean>>;
  capsLock: boolean; setCapsLock: (v: boolean) => void; loginError: string;
}>) {
  const { t } = useTranslation();

  return (
    <div className="relative group" dir="ltr">
      <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-muted-foreground group-focus-within:text-primary transition-colors duration-200">
        <span className="material-symbols-outlined text-xl" aria-hidden>lock</span>
      </div>
      <Input
        id="login-password"
        name="password"
        type={showPw ? 'text' : 'password'}
        value={password}
        onChange={e => setPassword(e.target.value)}
        onKeyUp={e => setCapsLock(e.getModifierState('CapsLock'))}
        placeholder="••••••••"
        required
        dir="ltr"
        autoComplete="current-password"
        aria-invalid={!!loginError}
        className="block h-12 w-full pl-12 pr-12 text-base bg-[var(--ds-field-bg)] border border-[var(--ds-field-border)] rounded-xl focus-within:ring-4 focus-within:ring-primary/20 focus-within:border-primary hover:border-[var(--ds-field-border)] transition-[border-color,box-shadow,background-color] duration-200 outline-none text-foreground placeholder:text-muted-foreground/50 text-left"
        inputClassName={!showPw ? 'tracking-[0.12em]' : 'tracking-normal'}
      />
      <Button variant="ghost"
        type="button"
        onClick={() => setShowPw(v => !v)}
        className="absolute inset-y-0 right-0 pr-3 h-full min-w-11 flex items-center text-muted-foreground hover:text-foreground transition-colors duration-200"
        aria-label={showPw ? t('hidePassword') : t('showPassword')}
      >
        {showPw ? <EyeOff size={20} /> : <Eye size={20} />}
      </Button>
      {capsLock && (
        <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 px-1 animate-slide-up mt-2" dir="auto">
          <span className="material-symbols-outlined text-sm" aria-hidden>warning</span>
          <span className="text-xs">{t('capsLockWarning')}</span>
        </div>
      )}
    </div>
  );
}

function LoginErrorAlert({ loginError }: Readonly<{ loginError: string }>) {
  if (!loginError) return null;
  return (
    <div className="flex items-center gap-2 bg-destructive/10 border border-destructive/25 rounded-xl px-4 py-3 animate-slide-up" role="alert" aria-live="assertive">
      <span className="material-symbols-outlined text-destructive text-lg flex-shrink-0" aria-hidden>error</span>
      <p className="text-destructive text-sm font-medium">{loginError}</p>
    </div>
  );
}

function LoginFormSection(props: LoginFormSectionProps) {
  const {
    email,
    setEmail,
    password,
    setPassword,
    showPw,
    setShowPw,
    rememberMe,
    setRememberMe,
    loading,
    loginError,
    settings,
    capsLock,
    setCapsLock,
    handleLogin,
    projectName,
    projectSubtitle,
  } = props;

  const { t, i18n } = useTranslation();
  const isRtl = i18n.language === 'ar';

  return (
    <section className="w-full lg:w-[48%] flex flex-col justify-between items-center px-6 py-8 sm:px-10 lg:px-12 xl:px-16 bg-background relative min-h-screen lg:min-h-0">

      <div className="w-full flex justify-between items-center">
        <div className="hidden lg:block text-xs font-semibold text-muted-foreground/60 tracking-wider uppercase">
          {projectName}
        </div>
        <div className="flex gap-2">
          <ThemeToggle className="h-10 w-10" />
          <LanguageToggle className="h-10 w-10" />
        </div>
      </div>

      <div className="lg:hidden flex flex-col items-center mb-6 pt-2">
        {settings?.logo_url ? (
          <span className="w-20 h-20 overflow-hidden shadow-card border border-border bg-card mb-3 rounded-xl flex items-center justify-center">
              <img
                src={brandLogoSrc(settings.logo_url, settings.updated_at)}
                alt={projectName}
                className="h-full w-full object-contain p-1"
                width={80}
                height={80}
            />
          </span>
        ) : (
          <div className="w-20 h-20 rounded-xl mb-3 flex items-center justify-center" style={{ background: 'var(--ds-primary)' }}>
            <span className="material-symbols-outlined text-5xl text-white" style={{ fontVariationSettings: "'FILL' 1" }} aria-hidden>local_shipping</span>
          </div>
        )}
        <h1 className="text-lg font-extrabold text-foreground text-center leading-tight max-w-[17rem]">{projectName}</h1>
        <p className="text-xs text-muted-foreground mt-1">{projectSubtitle}</p>
      </div>

      <div className="w-full max-w-[420px] my-auto py-4">

        <div className="mb-8">
          <h2 className="text-2xl font-extrabold text-foreground mb-2 text-start">{t('login')}</h2>
          <p className="text-sm text-muted-foreground text-start">{t('welcomeBack')}</p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">

          <div className="space-y-2">
            <label htmlFor="login-email" className="block text-sm font-medium text-muted-foreground text-start">{t('email')}</label>
            <div className="relative group" dir="ltr">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-muted-foreground group-focus-within:text-primary transition-colors duration-200">
                <span className="material-symbols-outlined text-xl" aria-hidden>mail</span>
              </div>
              <Input
                id="login-email"
                name="email"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="name@company.com"
                required
                dir="ltr"
                autoComplete="email"
                aria-invalid={!!loginError}
                className="block h-12 w-full pl-12 pr-4 text-base bg-[var(--ds-field-bg)] border border-[var(--ds-field-border)] rounded-xl focus-within:ring-4 focus-within:ring-primary/20 focus-within:border-primary hover:border-[var(--ds-field-border)] transition-[border-color,box-shadow,background-color] duration-200 outline-none text-foreground placeholder:text-muted-foreground/50 text-left"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="login-password" className="block text-sm font-medium text-muted-foreground text-start">{t('password')}</label>
            <PasswordField
              password={password}
              setPassword={setPassword}
              showPw={showPw}
              setShowPw={setShowPw}
              capsLock={capsLock}
              setCapsLock={setCapsLock}
              loginError={loginError}
            />
          </div>

          <div className="flex items-center gap-3 px-1">
            <Checkbox
              id="remember-me"
              checked={rememberMe}
              onCheckedChange={(v) => setRememberMe(v === true)}
              className="flex items-center gap-3 cursor-pointer select-none"
            >
              <span className="text-sm text-muted-foreground font-normal leading-none">{t('rememberMe')}</span>
            </Checkbox>
          </div>

          <LoginErrorAlert loginError={loginError} />

          <div>
            <Button variant="ghost"
              type="submit"
              disabled={loading}
              className="relative h-12 w-full px-5 bg-primary text-primary-foreground font-bold rounded-xl overflow-hidden active:scale-[0.98] transition-[transform,background-color,opacity] duration-200 flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed group"
            >
              <span
                className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none"
                style={{
                  background: 'linear-gradient(105deg, transparent 40%, rgba(255,255,255,0.15) 50%, transparent 60%)',
                  backgroundSize: '200% 100%',
                  animation: 'shimmer 1.8s linear infinite',
                }}
              />
              {loading ? (
                <><Loader2 size={18} className="animate-spin" /><span>{t('loginVerifying')}</span></>
              ) : (
                <>
                  <span>{t('login')}</span>
                  <span className={`material-symbols-outlined text-xl transition-transform ${isRtl ? 'rotate-180' : ''}`} aria-hidden>login</span>
                </>
              )}
            </Button>
          </div>
        </form>
      </div>

      {/* Security badge in outer corner */}
      <div className="hidden lg:flex items-center gap-2.5 bg-card/80 backdrop-blur-md py-2 px-4 border border-border/80 rounded-full shadow-sm hover:shadow-md transition-all duration-300 absolute bottom-6 start-6 select-none group">
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
        </span>
        <span className="material-symbols-outlined text-emerald-500 text-base" aria-hidden>verified_user</span>
        <span className="text-xs font-medium text-muted-foreground group-hover:text-foreground transition-colors">{t('secureConnection')}</span>
      </div>

      <div className="w-full flex flex-col items-center gap-1 pt-4 lg:hidden">
        <p className="text-center text-xs text-muted-foreground">
          {`© ${new Date().getFullYear()} ${projectName}`}
        </p>
        <p className="text-center text-[11px] text-muted-foreground/70">
          {`${t('poweredBy')} ${t('appName')}`}
        </p>
      </div>
    </section>
  );
}

const Login = () => {
  const {
    email, setEmail, password, setPassword, showPw, setShowPw, rememberMe, setRememberMe,
    loading, loginError, settings, capsLock, setCapsLock, handleLogin
  } = useLoginLogic();

  const { t, i18n } = useTranslation();
  const isRtl = i18n.language === 'ar';

  const projectName = isRtl
    ? settings?.project_name_ar || t('appName')
    : settings?.project_name_en || t('appName');
  const projectSubtitle = isRtl
    ? settings?.project_subtitle_ar || t('appSubtitle')
    : settings?.project_subtitle_en || t('appSubtitle');

  return (
    <div className="min-h-screen flex bg-background" dir={isRtl ? 'rtl' : 'ltr'}>
      <LoginFormSection
        email={email}
        setEmail={setEmail}
        password={password}
        setPassword={setPassword}
        showPw={showPw}
        setShowPw={setShowPw}
        rememberMe={rememberMe}
        setRememberMe={setRememberMe}
        loading={loading}
        loginError={loginError}
        settings={settings}
        capsLock={capsLock}
        setCapsLock={setCapsLock}
        handleLogin={handleLogin}
        projectName={projectName}
        projectSubtitle={projectSubtitle}
      />

      <LoginBrandingPanel
        settings={settings}
        projectName={projectName}
        projectSubtitle={projectSubtitle}
      />
    </div>
  );
};

export default Login;
