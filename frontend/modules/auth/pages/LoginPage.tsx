import { type Dispatch, type FormEvent, type SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Eye, EyeOff, Loader2, Lock, Mail, Truck, TriangleAlert } from 'lucide-react';
import { ThemeToggle } from '@shared/components/ThemeToggle';
import { LanguageToggle } from '@shared/components/LanguageToggle';
import { brandLogoSrc } from '@shared/lib/brandLogo';
import { Checkbox } from '@shared/components/ui/checkbox';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { useLoginForm, type SystemSettings } from '@modules/auth/hooks/useLoginForm';

/**
 * A single centred card, no marketing panel.
 *
 * هذه أداة تشغيل داخلية يفتحها الموظف كل صباح، لا صفحة هبوط تُقنع زائراً. اللوحة
 * السابقة كانت تملأ ٥٢٪ من الشاشة بلون أساسي مشبع وتدرجات وكرات ضبابية وأربع بطاقات
 * تسويقية — وكلها ممنوعة صراحةً في §8 من DESIGN.md. البنية الآن: شعار، اسم المشروع،
 * النموذج. اللون الوحيد الباقي دلالي: أحمر للخطأ، وكهرماني لتنبيه Caps Lock.
 */

/** The brand mark: the tenant's uploaded logo, or a neutral fallback. */
function LoginBrandMark({ settings, projectName }: Readonly<{ settings: SystemSettings | null; projectName: string }>) {
  if (settings?.logo_url) {
    return (
      <span className="h-16 w-16 overflow-hidden rounded-2xl border border-border bg-card flex items-center justify-center shrink-0">
        <img
          src={brandLogoSrc(settings.logo_url, settings.updated_at)}
          alt={projectName}
          className="h-full w-full object-contain p-1.5"
          width={64}
          height={64}
        />
      </span>
    );
  }
  return (
    <span className="h-16 w-16 rounded-2xl border border-border bg-primary/10 text-primary flex items-center justify-center shrink-0">
      <Truck size={30} aria-hidden />
    </span>
  );
}

function EmailField({ email, setEmail, invalid }: Readonly<{ email: string; setEmail: (v: string) => void; invalid: boolean }>) {
  const { t } = useTranslation();

  return (
    <div className="space-y-2">
      <label htmlFor="login-email" className="block text-sm font-medium text-foreground text-start">
        {t('email')}
      </label>
      {/* Credentials are always Latin-script, so the field stays LTR in both UI languages. */}
      <div className="relative group" dir="ltr">
        <span className="pointer-events-none absolute inset-y-0 left-0 pl-3.5 flex items-center text-muted-foreground group-focus-within:text-primary transition-colors">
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
          aria-invalid={invalid}
          className="h-11 w-full rounded-xl pl-11 pr-3 text-base text-left"
        />
      </div>
    </div>
  );
}

function PasswordField({
  password, setPassword, showPw, setShowPw, capsLock, setCapsLock, invalid,
}: Readonly<{
  password: string; setPassword: (v: string) => void;
  showPw: boolean; setShowPw: Dispatch<SetStateAction<boolean>>;
  capsLock: boolean; setCapsLock: (v: boolean) => void; invalid: boolean;
}>) {
  const { t } = useTranslation();

  return (
    <div className="space-y-2">
      <label htmlFor="login-password" className="block text-sm font-medium text-foreground text-start">
        {t('password')}
      </label>
      <div className="relative group" dir="ltr">
        <span className="pointer-events-none absolute inset-y-0 left-0 pl-3.5 flex items-center text-muted-foreground group-focus-within:text-primary transition-colors">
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
          aria-invalid={invalid}
          className="h-11 w-full rounded-xl pl-11 pr-11 text-base text-left"
          inputClassName={showPw ? 'tracking-normal' : 'tracking-[0.12em]'}
        />
        <Button
          variant="ghost"
          type="button"
          onClick={() => setShowPw((v) => !v)}
          className="absolute inset-y-0 right-0 h-full min-w-11 px-3 flex items-center text-muted-foreground hover:text-foreground"
          aria-label={showPw ? t('hidePassword') : t('showPassword')}
        >
          {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
        </Button>
      </div>
      {capsLock && (
        <p className="flex items-center gap-2 text-warning text-xs px-1" dir="auto">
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
      className="flex items-start gap-2.5 rounded-xl border border-destructive/25 bg-destructive/10 px-3.5 py-3"
      role="alert"
      aria-live="assertive"
    >
      <AlertCircle size={18} className="text-destructive shrink-0 mt-px" aria-hidden />
      <p className="text-destructive text-sm font-medium text-start">{loginError}</p>
    </div>
  );
}

export default function LoginPage() {
  const { t } = useTranslation();
  const {
    email, setEmail,
    password, setPassword,
    showPw, setShowPw,
    rememberMe, setRememberMe,
    loading, loginError,
    settings, capsLock, setCapsLock,
    handleLogin,
    isRtl, projectName, projectSubtitle,
  } = useLoginForm();

  const onSubmit = (e: FormEvent<HTMLFormElement>) => { void handleLogin(e); };

  return (
    <div className="min-h-screen bg-background flex flex-col" dir={isRtl ? 'rtl' : 'ltr'}>
      <header className="flex justify-end gap-2 p-4 sm:p-6">
        <ThemeToggle className="h-10 w-10" />
        <LanguageToggle className="h-10 w-10" />
      </header>

      <main className="flex-1 flex items-center justify-center px-4 pb-10">
        <div className="w-full max-w-[400px]">
          <div className="flex flex-col items-center text-center mb-7">
            <LoginBrandMark settings={settings} projectName={projectName} />
            <h1 className="mt-4 text-xl font-bold text-foreground leading-tight">{projectName}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{projectSubtitle}</p>
          </div>

          <section className="rounded-2xl border border-border bg-card p-6 sm:p-7 shadow-card">
            {/* The e2e suite and screen readers both key off this heading. */}
            <h2 className="text-lg font-bold text-foreground text-start">{t('login')}</h2>
            <p className="mt-1 mb-6 text-sm text-muted-foreground text-start">{t('welcomeBack')}</p>

            <form onSubmit={onSubmit} className="space-y-4" noValidate={false}>
              <EmailField email={email} setEmail={setEmail} invalid={!!loginError} />

              <PasswordField
                password={password}
                setPassword={setPassword}
                showPw={showPw}
                setShowPw={setShowPw}
                capsLock={capsLock}
                setCapsLock={setCapsLock}
                invalid={!!loginError}
              />

              <Checkbox
                id="remember-me"
                checked={rememberMe}
                onCheckedChange={(v) => setRememberMe(v === true)}
                className="flex items-center gap-3 cursor-pointer select-none"
              >
                <span className="text-sm text-muted-foreground leading-none">{t('rememberMe')}</span>
              </Checkbox>

              <LoginErrorAlert loginError={loginError} />

              <Button
                variant="ghost"
                type="submit"
                disabled={loading}
                className="h-11 w-full rounded-xl bg-primary text-primary-foreground font-semibold flex items-center justify-center gap-2 transition-[background-color,opacity] active:scale-[0.99] disabled:opacity-70 disabled:cursor-not-allowed"
              >
                {loading ? (
                  <>
                    <Loader2 size={18} className="animate-spin" aria-hidden />
                    <span>{t('loginVerifying')}</span>
                  </>
                ) : (
                  <span>{t('login')}</span>
                )}
              </Button>
            </form>
          </section>

          <p className="mt-6 text-center text-xs text-muted-foreground">
            {`© ${new Date().getFullYear()} ${projectName}`}
          </p>
        </div>
      </main>
    </div>
  );
}
