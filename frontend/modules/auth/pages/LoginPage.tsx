import { type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle, ArrowLeft, ArrowRight, Eye, EyeOff, Lock, Mail,
  LogIn, ShieldCheck, Truck, TriangleAlert,
} from 'lucide-react';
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
      <Truck size={25} aria-hidden />
    </span>
  );
}

function EmailField({ email, setEmail, invalid, errorId }: Readonly<{ email: string; setEmail: (v: string) => void; invalid: boolean; errorId?: string }>) {
  const { t } = useTranslation();

  return (
    <div className="space-y-2">
      <label id="login-email-label" htmlFor="login-email" className="block text-sm font-bold text-foreground text-start">
        {t('email')}
      </label>
      <div className="relative group" dir="ltr">
        <span className="pointer-events-none absolute left-0 top-0 flex h-14 items-center pl-4 text-primary">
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
          className="h-14 w-full rounded-xl border-primary/25 bg-background pl-12 pr-4 text-base text-left shadow-none"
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
      <label id="login-password-label" htmlFor="login-password" className="block text-sm font-bold text-foreground text-start">
        {t('password')}
      </label>
      <div className="relative group" dir="ltr">
        <span className="pointer-events-none absolute left-0 top-0 flex h-14 items-center pl-4 text-primary">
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
          className="h-14 w-full rounded-xl border-primary/25 bg-background pl-12 pr-12 text-base text-left shadow-none"
          inputClassName={`text-foreground placeholder:text-foreground ${showPw ? 'text-[1.25rem] tracking-normal md:text-[1.25rem]' : 'font-mono text-[1.5rem] tracking-[0.08em] md:text-[1.5rem]'}`}
        />
        <Button
          variant="ghost"
          type="button"
          onClick={() => setShowPw((value) => !value)}
          className="absolute end-0 top-0 h-14 min-w-12 rounded-xl px-4 text-foreground hover:text-primary"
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

export default function LoginPage() {
  const { t } = useTranslation();
  const {
    email, setEmail,
    password, setPassword,
    showPw, setShowPw,
    rememberMe, setRememberMe,
    loading, loginError, credentialsInvalid,
    settings, capsLock, setCapsLock,
    handleLogin,
    isRtl, projectName, projectSubtitle,
  } = useLoginForm();

  const onSubmit = (event: FormEvent<HTMLFormElement>) => { void handleLogin(event); };
  const DirectionArrow = isRtl ? ArrowLeft : ArrowRight;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-background text-foreground" dir={isRtl ? 'rtl' : 'ltr'}>
      <header className="border-b border-primary/15">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-5 py-5 sm:px-8 lg:px-12">
          <div className="flex min-w-0 items-center gap-3">
            <LoginBrandMark settings={settings} projectName={projectName} />
            <div className="min-w-0">
              <p className="truncate text-lg font-extrabold text-foreground">{projectName}</p>
              <p className="mt-0.5 truncate text-xs text-foreground sm:text-sm">{projectSubtitle}</p>
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            <ThemeToggle className="rounded-xl border-primary/20 bg-background text-foreground" />
            <LanguageToggle className="rounded-xl border-primary/20 bg-background text-foreground" />
          </div>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-7xl flex-1 items-center gap-16 px-5 py-6 sm:px-8 sm:py-12 lg:grid-cols-2 lg:gap-20 lg:px-12 xl:gap-28">
        <section className="mx-auto w-full max-w-md lg:max-w-sm xl:max-w-md" aria-labelledby="login-title">
          <div className="mb-6 text-start sm:mb-8">
            <span className="mb-6 hidden h-12 w-12 items-center justify-center rounded-xl border border-primary/20 text-primary sm:inline-flex" aria-hidden>
              <LogIn size={24} strokeWidth={1.8} />
            </span>
            <h1 id="login-title" className="text-3xl font-extrabold leading-tight text-foreground sm:text-4xl">{t('login')}</h1>
            <p className="mt-3 max-w-sm text-base leading-7 text-foreground">{t('welcomeBack')}</p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4 sm:space-y-5" noValidate={false}>
            <EmailField email={email} setEmail={setEmail} invalid={credentialsInvalid} errorId={loginError ? 'login-error' : undefined} />
            <PasswordField
              password={password}
              setPassword={setPassword}
              showPw={showPw}
              setShowPw={setShowPw}
              capsLock={capsLock}
              setCapsLock={setCapsLock}
              invalid={credentialsInvalid}
              errorId={loginError ? 'login-error' : undefined}
            />

            <Checkbox
              id="remember-me"
              checked={rememberMe}
              onCheckedChange={(value) => setRememberMe(value === true)}
              className="flex min-h-11 cursor-pointer select-none items-center gap-3"
            >
              <span className="text-sm leading-none text-foreground">{t('rememberMe')}</span>
            </Checkbox>

            <LoginErrorAlert loginError={loginError} />

            <Button
              type="submit"
              disabled={loading}
              aria-busy={loading}
              className="group h-14 w-full rounded-xl text-base font-bold shadow-none transition-colors disabled:cursor-not-allowed disabled:opacity-70"
            >
              {loading ? (
                <>
                  <LoadingDots />
                  <span>{t('loginVerifying')}</span>
                </>
              ) : (
                <>
                  <span>{t('login')}</span>
                  <DirectionArrow size={18} className="transition-transform group-hover:-translate-x-0.5 ltr:group-hover:translate-x-0.5 motion-reduce:transform-none" aria-hidden />
                </>
              )}
            </Button>
          </form>

          <p className="mt-6 flex items-center justify-center gap-2 text-sm text-foreground">
            <ShieldCheck size={17} className="shrink-0 text-primary" aria-hidden />
            {isRtl ? 'دخول آمن إلى مساحة عملك' : 'Secure access to your workspace'}
          </p>
        </section>
        <LoginVisual isRtl={isRtl} />
      </main>

      <footer className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 border-t border-primary/15 px-5 py-5 text-xs text-foreground sm:px-8 lg:px-12">
        <span>{`© ${new Date().getFullYear()} ${projectName}`}</span>
        <span>{isRtl ? 'مساحة عمل فريقك' : 'Your team’s workspace'}</span>
      </footer>
    </div>
  );
}
