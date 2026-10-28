import { type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle, ArrowLeft, ArrowRight, Eye, EyeOff, Lock, Mail,
  ShieldCheck, TriangleAlert,
} from 'lucide-react';
import { RouteMark } from '@shared/components/RouteMark';
import { logError } from '@shared/lib/logger';
import { ThemeToggle } from '@shared/components/ThemeToggle';
import { LanguageToggle } from '@shared/components/LanguageToggle';
import { brandLogoSrc } from '@shared/lib/brandLogo';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { useLoginForm, type SystemSettings } from '@modules/auth/hooks/useLoginForm';
import { LoginVisual } from '@modules/auth/components/LoginVisual';

function LoginBrandMark({ settings, projectName }: Readonly<{ settings: SystemSettings | null; projectName: string }>) {
  if (settings?.logo_url) {
    return (
      <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-primary/15 bg-background">
        <img
          src={brandLogoSrc(settings.logo_url, settings.updated_at)}
          alt={projectName}
          className="h-full w-full object-contain p-1.5"
          width={48}
          height={48}
        />
      </span>
    );
  }

  return (
    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
      <RouteMark size={28} />
    </span>
  );
}

function EmailField({ email, setEmail, invalid, errorId }: Readonly<{ email: string; setEmail: (v: string) => void; invalid: boolean; errorId?: string }>) {
  const { t } = useTranslation();

  return (
    <div className="space-y-2">
      <label id="login-email-label" htmlFor="login-email" className="block text-sm font-semibold text-foreground text-start">
        {t('email')}
      </label>
      <div className="relative group" dir="ltr">
        <span className="pointer-events-none absolute left-0 top-0 flex h-12 items-center pl-4 text-muted-foreground">
          <Mail size={18} aria-hidden />
        </span>
        <Input
          id="login-email"
          name="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@company.com"
          required
          dir="ltr"
          autoComplete="email"
          aria-label={t('email')}
          aria-describedby={errorId}
          aria-invalid={invalid}
          className="h-12 w-full rounded-lg bg-card pl-12 pr-4 text-base text-left shadow-none"
          inputClassName="text-[1rem] text-foreground placeholder:text-foreground md:text-[1rem]"
        />
      </div>
    </div>
  );
}

function PasswordField({
  password, setPassword, showPw, setShowPw, capsLock, setCapsLock, invalid, errorId,
}: Readonly<{
  password: string;
  setPassword: (v: string) => void;
  showPw: boolean;
  setShowPw: Dispatch<SetStateAction<boolean>>;
  capsLock: boolean;
  setCapsLock: (v: boolean) => void;
  invalid: boolean;
  errorId?: string;
}>) {
  const { t } = useTranslation();

  return (
    <div className="space-y-2">
      <label id="login-password-label" htmlFor="login-password" className="block text-sm font-semibold text-foreground text-start">
        {t('password')}
      </label>
      <div className="relative group" dir="ltr">
        <span className="pointer-events-none absolute left-0 top-0 flex h-12 items-center pl-4 text-muted-foreground">
          <Lock size={18} aria-hidden />
        </span>
        <Input
          id="login-password"
          name="password"
          type={showPw ? 'text' : 'password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyUp={(e) => setCapsLock(e.getModifierState('CapsLock'))}
          placeholder="••••••••"
          required
          dir="ltr"
          autoComplete="current-password"
          aria-label={t('password')}
          aria-describedby={errorId}
          aria-invalid={invalid}
          className="h-12 w-full rounded-lg bg-card pl-12 pr-12 text-base text-left shadow-none"
          inputClassName={`text-foreground placeholder:text-foreground ${showPw ? 'text-[1.25rem] tracking-normal md:text-[1.25rem]' : 'font-mono text-[1.5rem] tracking-[0.08em] md:text-[1.5rem]'}`}
        />
        <Button
          variant="ghost"
          type="button"
          onClick={() => setShowPw((value) => !value)}
          className="absolute end-0 top-0 h-12 min-w-12 rounded-lg px-4 text-muted-foreground hover:text-foreground"
          aria-label={showPw ? t('hidePassword') : t('showPassword')}
        >
          {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
        </Button>
      </div>
      {capsLock && (
        <p className="flex items-center gap-2 px-1 text-sm text-warning" dir="auto">
          <TriangleAlert size={14} aria-hidden />
          {t('capsLockWarning')}
        </p>
      )}
    </div>
  );
}

function LoginErrorAlert({ loginError }: Readonly<{ loginError: string }>) {
  if (!loginError) return null;

  return (
    <div
      id="login-error"
      className="flex items-start gap-2.5 rounded-lg border border-destructive/25 bg-destructive/10 px-3.5 py-3"
      role="alert"
      aria-live="assertive"
    >
      <AlertCircle size={18} className="mt-px shrink-0 text-destructive" aria-hidden />
      <p className="text-start text-sm font-medium text-destructive">{loginError}</p>
    </div>
  );
}

function LoadingDots() {
  return (
    <span className="flex gap-1" aria-hidden>
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current motion-reduce:animate-none" />
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current [animation-delay:150ms] motion-reduce:animate-none" />
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current [animation-delay:300ms] motion-reduce:animate-none" />
    </span>
  );
}

function LoginHeader({ settings, projectName, projectSubtitle }: Readonly<{ settings: SystemSettings | null; projectName: string; projectSubtitle: string }>) {
  return (
    <header className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <LoginBrandMark settings={settings} projectName={projectName} />
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-bold text-foreground">{projectName}</p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{projectSubtitle}</p>
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        <ThemeToggle />
        <LanguageToggle />
      </div>
    </header>
  );
}

function LoginFooter({ projectName, isRtl }: Readonly<{ projectName: string; isRtl: boolean }>) {
  return (
    <footer className="flex items-center justify-between gap-4 text-xs text-muted-foreground">
      <span>{`© ${new Date().getFullYear()} ${projectName}`}</span>
      <span>{isRtl ? 'مساحة عمل فريقك' : 'Your team’s workspace'}</span>
    </footer>
  );
}

function LoginSubmitButton({ loading, isRtl }: Readonly<{ loading: boolean; isRtl: boolean }>) {
  const { t } = useTranslation();
  const DirectionArrow = isRtl ? ArrowLeft : ArrowRight;

  return (
    <Button
      type="submit"
      disabled={loading}
      aria-busy={loading}
      className="group h-12 w-full rounded-lg text-base font-semibold shadow-none transition-colors disabled:cursor-not-allowed disabled:opacity-70"
    >
      {loading ? <LoadingDots /> : null}
      <span>{loading ? t('loginVerifying') : t('login')}</span>
      {loading ? null : (
        <DirectionArrow size={18} className="transition-transform group-hover:-translate-x-0.5 ltr:group-hover:translate-x-0.5 motion-reduce:transform-none" aria-hidden />
      )}
    </Button>
  );
}

function RememberMeField({ rememberMe, setRememberMe }: Readonly<{ rememberMe: boolean; setRememberMe: (v: boolean) => void }>) {
  const { t } = useTranslation();

  return (
    <Checkbox
      id="remember-me"
      checked={rememberMe}
      onCheckedChange={(value) => setRememberMe(value === true)}
      className="flex min-h-11 cursor-pointer select-none items-center gap-3"
    >
      <span className="text-sm leading-none text-foreground">{t('rememberMe')}</span>
    </Checkbox>
  );
}

function LoginFormSection({ form }: Readonly<{ form: ReturnType<typeof useLoginForm> }>) {
  const { t } = useTranslation();
  const errorId = form.loginError ? 'login-error' : undefined;
  // handleLogin reports its own failures; this catch only logs anything it missed.
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    form.handleLogin(event).catch((err: unknown) => logError('[Login] submit failed', err));
  };

  return (
    <main className="flex w-full max-w-md flex-1 flex-col justify-center" aria-labelledby="login-title">
      <div className="mb-6 text-start sm:mb-8">
        <h1 id="login-title" className="font-display text-3xl font-semibold leading-tight text-foreground sm:text-4xl">{t('login')}</h1>
        <p className="mt-3 max-w-sm text-base leading-7 text-muted-foreground">{t('welcomeBack')}</p>
      </div>

      <form onSubmit={onSubmit} className="space-y-4 sm:space-y-5" noValidate={false}>
        <EmailField email={form.email} setEmail={form.setEmail} invalid={form.credentialsInvalid} errorId={errorId} />
        <PasswordField
          password={form.password}
          setPassword={form.setPassword}
          showPw={form.showPw}
          setShowPw={form.setShowPw}
          capsLock={form.capsLock}
          setCapsLock={form.setCapsLock}
          invalid={form.credentialsInvalid}
          errorId={errorId}
        />
        <RememberMeField rememberMe={form.rememberMe} setRememberMe={form.setRememberMe} />
        <LoginErrorAlert loginError={form.loginError} />
        <LoginSubmitButton loading={form.loading} isRtl={form.isRtl} />
      </form>

      <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
        <ShieldCheck size={17} className="shrink-0 text-success" aria-hidden />
        {form.isRtl ? 'دخول آمن إلى مساحة عملك' : 'Secure access to your workspace'}
      </p>
    </main>
  );
}

export default function LoginPage() {
  const form = useLoginForm();
  const { isRtl, settings, projectName, projectSubtitle } = form;

  return (
    // Split screen: the form column on the start side, the rail-coloured panel beside it
    // from lg up. Below lg the form column is the whole page.
    <div className="flex min-h-[100dvh] bg-card text-foreground" dir={isRtl ? 'rtl' : 'ltr'}>
      <div className="flex w-full min-w-0 flex-col gap-10 px-5 py-6 sm:px-8 lg:w-[600px] lg:shrink-0 lg:px-[72px] lg:py-10">
        <LoginHeader settings={settings} projectName={projectName} projectSubtitle={projectSubtitle} />
        <LoginFormSection form={form} />
        <LoginFooter projectName={projectName} isRtl={isRtl} />
      </div>
      <LoginVisual isRtl={isRtl} />
    </div>
  );
}
