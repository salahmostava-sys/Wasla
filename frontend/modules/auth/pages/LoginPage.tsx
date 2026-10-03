import { type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle, ArrowLeft, ArrowRight, Eye, EyeOff, Lock, Mail,
  ShieldCheck, Truck, TriangleAlert,
} from 'lucide-react';
import { ThemeToggle } from '@shared/components/ThemeToggle';
import { LanguageToggle } from '@shared/components/LanguageToggle';
import { brandLogoSrc } from '@shared/lib/brandLogo';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { useLoginForm, type SystemSettings } from '@modules/auth/hooks/useLoginForm';

function LoginBrandMark({ settings, projectName }: Readonly<{ settings: SystemSettings | null; projectName: string }>) {
  if (settings?.logo_url) {
    return (
      <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-card">
        <img
          src={brandLogoSrc(settings.logo_url, settings.updated_at)}
          alt={projectName}
          className="h-full w-full object-contain p-1.5"
          width={56}
          height={56}
        />
      </span>
    );
  }

  return (
    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
      <Truck size={27} aria-hidden />
    </span>
  );
}

function EmailField({ email, setEmail, invalid, errorId }: Readonly<{ email: string; setEmail: (v: string) => void; invalid: boolean; errorId?: string }>) {
  const { t } = useTranslation();

  return (
    <div className="space-y-2">
      <label htmlFor="login-email" className="block text-sm font-medium text-foreground text-start">
        {t('email')}
      </label>
      <div className="relative group" dir="ltr">
        <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-muted-foreground transition-colors group-focus-within:text-primary">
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
          className="h-12 w-full rounded-lg border-border bg-background pl-11 pr-3 text-base text-left shadow-none"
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
      <label htmlFor="login-password" className="block text-sm font-medium text-foreground text-start">
        {t('password')}
      </label>
      <div className="relative group" dir="ltr">
        <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-muted-foreground transition-colors group-focus-within:text-primary">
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
          className="h-12 w-full rounded-lg border-border bg-background pl-11 pr-11 text-base text-left shadow-none"
          inputClassName={showPw ? 'tracking-normal' : 'tracking-[0.12em]'}
        />
        <Button
          variant="ghost"
          type="button"
          onClick={() => setShowPw((value) => !value)}
          className="absolute inset-y-0 right-0 h-full min-w-11 px-3 text-muted-foreground hover:text-foreground"
          aria-label={showPw ? t('hidePassword') : t('showPassword')}
        >
          {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
        </Button>
      </div>
      {capsLock && (
        <p className="flex items-center gap-2 px-1 text-xs text-warning" dir="auto">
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
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current [animation-delay:150ms]" />
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current [animation-delay:300ms]" />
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
    <div className="min-h-[100dvh] bg-background" dir={isRtl ? 'rtl' : 'ltr'}>
      <main className="grid min-h-[100dvh] lg:grid-cols-[minmax(340px,0.82fr)_minmax(520px,1.18fr)]">
        <aside className="relative hidden overflow-hidden border-e border-border bg-muted/35 lg:flex lg:flex-col lg:justify-between lg:p-10 xl:p-14">
          <div className="absolute inset-x-0 top-0 h-1 bg-primary" aria-hidden />

          <div className="flex items-center gap-3">
            <LoginBrandMark settings={settings} projectName={projectName} />
            <div className="min-w-0">
              <p className="truncate text-lg font-bold text-foreground">{projectName}</p>
              <p className="mt-0.5 truncate text-sm text-muted-foreground">{projectSubtitle}</p>
            </div>
          </div>

          <div className="max-w-md border-s-2 border-primary ps-6">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[hsl(var(--primary-text))]">
              {isRtl ? 'بوابة العمليات' : 'Operations portal'}
            </p>
            <p className="mt-4 text-[clamp(2rem,3vw,3.25rem)] font-bold leading-[1.15] tracking-tight text-foreground">
              {isRtl ? 'كل عمليات التوصيل، في مكان واحد.' : 'Every delivery operation, in one place.'}
            </p>
            <p className="mt-5 max-w-[38ch] text-base leading-7 text-muted-foreground">
              {isRtl
                ? 'ادخل إلى مساحة العمل لمتابعة الطلبات والسائقين والتقارير اليومية.'
                : 'Enter your workspace to manage orders, riders, and daily reporting.'}
            </p>
          </div>

          <div className="flex items-center gap-3 border-t border-border pt-6 text-sm text-muted-foreground">
            <ShieldCheck className="text-success" size={20} aria-hidden />
            <span>{isRtl ? 'وصول آمن ومخصص لفريق العمل' : 'Secure access for your operations team'}</span>
          </div>
        </aside>

        <section className="flex min-h-[100dvh] flex-col bg-card">
          <header className="flex items-center justify-between border-b border-border px-4 py-3 sm:px-8 lg:justify-end lg:border-b-0 lg:px-10 lg:py-6">
            <div className="flex min-w-0 items-center gap-3 lg:hidden">
              <LoginBrandMark settings={settings} projectName={projectName} />
              <div className="min-w-0">
                <p className="truncate font-bold text-foreground">{projectName}</p>
                <p className="truncate text-xs text-muted-foreground">{projectSubtitle}</p>
              </div>
            </div>
            <div className="flex gap-2">
              <ThemeToggle className="h-11 w-11" />
              <LanguageToggle className="h-11 w-11" />
            </div>
          </header>

          <div className="flex flex-1 items-center px-4 py-10 sm:px-8 lg:px-12 xl:px-20">
            <div className="mx-auto w-full max-w-[440px]">
              <div className="mb-8 text-start">
                <p className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-[hsl(var(--primary-text))]">
                  {isRtl ? 'حساب الموظف' : 'Team account'}
                </p>
                <h1 className="text-[clamp(1.75rem,4vw,2.25rem)] font-bold leading-tight text-foreground">{t('login')}</h1>
                <p className="mt-2 text-base leading-6 text-muted-foreground">{t('welcomeBack')}</p>
              </div>

              <form onSubmit={onSubmit} className="space-y-5" noValidate={false}>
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
                  <span className="text-sm leading-none text-muted-foreground">{t('rememberMe')}</span>
                </Checkbox>

                <LoginErrorAlert loginError={loginError} />

                <Button
                  type="submit"
                  disabled={loading}
                  className="group h-12 w-full rounded-lg font-semibold shadow-none transition-[transform,background-color,opacity] active:-translate-y-px disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {loading ? (
                    <>
                      <LoadingDots />
                      <span>{t('loginVerifying')}</span>
                    </>
                  ) : (
                    <>
                      <span>{t('login')}</span>
                      <DirectionArrow size={18} className="transition-transform group-hover:-translate-x-0.5 ltr:group-hover:translate-x-0.5" aria-hidden />
                    </>
                  )}
                </Button>
              </form>

              <p className="mt-10 border-t border-border pt-5 text-start text-xs text-muted-foreground">
                {`© ${new Date().getFullYear()} ${projectName}`}
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
