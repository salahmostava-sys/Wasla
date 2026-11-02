import type React from 'react';
import { useState, useRef, useEffect } from 'react';
import { Camera, Eye, EyeOff, Check, AlertCircle, User } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Input } from '@shared/components/ui/input';
import { Label } from '@shared/components/ui/label';
import { getInitials } from '@shared/components/ui/avatar-group';
import { useToast } from '@shared/hooks/use-toast';
import { useAuth } from '@app/providers/AuthContext';
import { useLanguage } from '@app/providers/LanguageContext';
import { cn } from '@shared/lib/utils';
import { settingsHubService } from '@services/settingsHubService';
import { validateUploadFile } from '@shared/lib/validation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { QueryErrorRetry } from '@shared/components/QueryErrorRetry';
import { useTranslation } from 'react-i18next';
import { SkeletonPage } from '@shared/components/ui/skeleton';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { settingsQueryKeys } from '@shared/lib/queryKeys/settings';

const getStrength = (pw: string) => {
  if (!pw) return 0;
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  return Math.min(3, Math.floor(score * 3 / 5));
};

const strengthColor = (s: number) => {
  if (s === 1) return 'bg-destructive';
  if (s === 2) return 'bg-warning';
  return 'bg-success';
};

const SectionHeader = ({ icon, title, subtitle }: Readonly<{ icon: React.ReactNode; title: string; subtitle?: string }>) => (
  <div className="flex items-center gap-3 pb-4 mb-5" style={{ borderBottom: '1px solid var(--ds-surface-container)' }}>
    <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 bg-primary/10 text-primary">
      {icon}
    </div>
    <div>
      <h2 className="text-base font-bold" style={{ color: 'var(--ds-on-surface)' }}>{title}</h2>
      {subtitle && <p className="text-xs" style={{ color: 'var(--ds-on-surface-variant)' }}>{subtitle}</p>}
    </div>
  </div>
);

type PwFieldId = 'current' | 'next' | 'confirm';
type PwFieldProps = Readonly<{
  id: PwFieldId;
  label: string;
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  onToggle: () => void;
}>;

const PwField = ({ id, label, value, onChange, show, onToggle, isRTL }: Readonly<PwFieldProps & { isRTL: boolean }>) => (
  <div>
    <Label htmlFor={id} className="text-sm mb-1.5 block" style={{ color: 'var(--ds-on-surface-variant)' }}>{label}</Label>
    <div className="relative" dir="ltr">
      <Input id={id} type={show ? 'text' : 'password'} autoComplete={id === 'current' ? 'current-password' : 'new-password'} value={value} onChange={e => onChange(e.target.value)} className="pe-10" dir="ltr" />
      <Button variant="ghost" type="button" onClick={onToggle} aria-label={`${isRTL ? (show ? 'إخفاء' : 'إظهار') : (show ? 'Hide' : 'Show')} ${label}`} aria-pressed={show} aria-controls={id} className="absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
        {show ? <EyeOff size={15} /> : <Eye size={15} />}
      </Button>
    </div>
  </div>
);

interface ProfileSettingsContentProps {
  /** إخفاء عنوان القسم العلوي (عند عرض الصفحة المستقلة التي تحتوي على h1) */
  omitPageHeading?: boolean;
}

export default function ProfileSettingsContent({ omitPageHeading = false }: Readonly<ProfileSettingsContentProps>) { // NOSONAR: settings page combines profile and password flows
  const { user } = useAuth();
  const { userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const { toast } = useToast();
  const { isRTL } = useLanguage();
  const { t } = useTranslation();
  const fileRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  const { data: profileData, isLoading: profileLoading, error: profileError, refetch: refetchProfile } = useQuery({
    queryKey: settingsQueryKeys.profile(uid),
    queryFn: () => {
      if (!user?.id) throw new Error('User is not authenticated');
      return settingsHubService.getProfileByUserId(user.id);
    },
    enabled: !!user,
    staleTime: 5 * 60_000,
  });

  const [profile, setProfile] = useState({ name: '', avatar_url: '' });
  const syncedProfile = useRef<{ userId: string; name: string; avatar_url: string } | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [showPw, setShowPw] = useState({ current: false, next: false, confirm: false });
  const [savingPw, setSavingPw] = useState(false);
  const [pwError, setPwError] = useState('');

  const strength = getStrength(pw.next);

  let strengthTextClass = 'text-success';
  if (strength === 1) strengthTextClass = 'text-destructive';
  else if (strength === 2) strengthTextClass = 'text-warning';

  const passwordsMatch = pw.next === pw.confirm;

  // Preserve local edits for this account; a different account must never inherit them.
  useEffect(() => {
    const previous = syncedProfile.current;
    if (previous?.userId !== uid) {
      syncedProfile.current = { userId: uid, name: '', avatar_url: '' };
      setProfile({ name: '', avatar_url: '' });
      setAvatarFile(null);
      setPreviewUrl(null);
    }
    if (!profileData) return;
    const baseline = syncedProfile.current;
    if (baseline?.userId === uid && (profile.name !== baseline.name || profile.avatar_url !== baseline.avatar_url || avatarFile) && previous?.userId === uid) return;
    const next = { name: profileData.name ?? '', avatar_url: profileData.avatar_url ?? '' };
    if (profile.name !== next.name || profile.avatar_url !== next.avatar_url) setProfile(next);
    syncedProfile.current = { userId: uid, ...next };
  }, [profileData, uid, profile.name, profile.avatar_url, avatarFile]);

  // Revoke preview ObjectURL on cleanup to prevent memory leak
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validation = validateUploadFile(file, {
      allowedTypes: ['image/jpeg', 'image/png', 'image/webp'],
    });
    if (!validation.valid) {
      toast({ title: validation.error, variant: 'destructive' });
      return;
    }
    setAvatarFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const saveProfile = async () => {
    if (!user) return;
    setSavingProfile(true);
    try {
      let avatar_url = profile.avatar_url;
      if (avatarFile) {
        const ext = avatarFile.name.split('.').pop();
        const path = `${user.id}/avatar.${ext}`;
        const uploadData = await settingsHubService.uploadAvatar(path, avatarFile);
        const { data: urlData } = settingsHubService.getAvatarPublicUrl(uploadData.path);
        avatar_url = urlData.publicUrl;
      }
      await settingsHubService.updateProfileByUserId(user.id, { name: profile.name.trim(), avatar_url });
      const saved = { name: profile.name.trim(), avatar_url };
      syncedProfile.current = { userId: uid, ...saved };
      queryClient.setQueryData(settingsQueryKeys.profile(uid), saved);
      setProfile(saved);
      setAvatarFile(null);
      toast({ title: t('profileSaved') });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      toast({ title: t('profileSaveError'), description: message, variant: 'destructive' });
    } finally {
      setSavingProfile(false);
    }
  };

  const changePassword = async () => {
    setPwError('');
    if (!pw.current) {
      setPwError(t('profileCurrentPasswordRequired'));
      return;
    }
    if (!pw.next || pw.next.length < 8) {
      setPwError(t('profilePasswordLengthError'));
      return;
    }
    if (pw.next !== pw.confirm) {
      setPwError(t('profilePasswordsMismatch'));
      return;
    }
    setSavingPw(true);
    try {
      await settingsHubService.changePassword(pw.current, pw.next);
    } catch (e: unknown) {
      setSavingPw(false);
      setPwError(e instanceof Error ? e.message : String(e));
      return;
    }
    setSavingPw(false);
    toast({ title: t('profilePasswordChanged') });
    setPw({ current: '', next: '', confirm: '' });
  };

  const avatarSrc = previewUrl || profile.avatar_url || null;
  const initial = getInitials(profile.name || user?.email || 'U');

  if (profileLoading) return <SkeletonPage label={t('loading')} />;

  if (profileError) return (
    <QueryErrorRetry
      error={profileError}
      onRetry={() => refetchProfile().catch(() => {})}
      title={t('profileLoadError')}
    />
  );

  return (
    <div className="mx-auto max-w-5xl space-y-5" dir={isRTL ? 'rtl' : 'ltr'}>
      {!omitPageHeading && (
        <SectionHeader
          icon={<User size={20} />}
          title={t('profile')}
          subtitle={t('profileEditSubtitle')}
        />
      )}

      {/* Avatar */}
      <section className="rounded-xl border border-border bg-card p-5 sm:p-6">
        <p className="text-sm font-semibold text-foreground">
          {t('profilePhoto')}
        </p>
        <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="relative flex-shrink-0">
            {avatarSrc ? (
              <img src={avatarSrc} alt={t('profilePhotoAlt')} width={80} height={80} className="w-20 h-20 rounded-full object-cover border-2 border-border" />
            ) : (
              <div className="w-20 h-20 rounded-full flex items-center justify-center text-3xl font-bold border-2 border-border bg-primary/10 text-primary">
                {initial}
              </div>
            )}
            <Button variant="ghost"
              type="button"
              onClick={() => fileRef.current?.click()}
              aria-label={t('profileChangePhoto')}
              className="absolute bottom-0 end-0 w-7 h-7 bg-primary text-primary-foreground flex items-center justify-center shadow-card transition-opacity hover:opacity-90 rounded-2xl"
            >
              <Camera size={12} />
            </Button>
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <Button variant="outline" size="sm" className="gap-2" onClick={() => fileRef.current?.click()}>
              <Camera size={14} />
              {t('profileChangePhoto')}
            </Button>
            <p className="text-xs text-muted-foreground">
              {t('profilePhotoRequirements')}
            </p>
            {avatarFile && <p className="truncate text-xs text-primary">{avatarFile.name}</p>}
          </div>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleFileChange} />
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
      {/* Personal Info */}
      <section className="space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
        <p className="text-sm font-semibold text-foreground">
          {t('profilePersonalInfo')}
        </p>
        <div>
          <Label htmlFor="profile-name" className="text-sm mb-1.5 block text-foreground/80">{t('fullName')}</Label>
          <Input id="profile-name" value={profile.name} onChange={e => setProfile(p => ({ ...p, name: e.target.value }))} placeholder={t('profileNamePlaceholder')} />
        </div>
        <div>
          <Label htmlFor="profile-email" className="text-sm mb-1.5 block text-foreground/80">{t('email')}</Label>
          <Input id="profile-email" value={user?.email ?? ''} readOnly dir="ltr" className="bg-muted/40 text-muted-foreground cursor-default" />
          <p className="text-xs text-muted-foreground mt-1.5 flex items-center gap-1">
            <AlertCircle size={11} />
            {t('profileEmailChangeHint')}
          </p>
        </div>
        <Button onClick={saveProfile} disabled={savingProfile} className="w-full gap-2 sm:w-auto">
          {savingProfile ? (
            t('profileSaving')
          ) : (
            <>
              <Check size={15} />
              {t('saveChanges')}
            </>
          )}
        </Button>
      </section>

      {/* Change Password */}
      <section className="space-y-4 rounded-xl border border-border bg-card p-5 sm:p-6">
        <p className="text-sm font-semibold text-foreground">
          {t('profileChangePassword')}
        </p>
        <PwField
          id="current"
          isRTL={isRTL}
          label={t('profileCurrentPassword')}
          value={pw.current}
          onChange={v => { setPw(p => ({ ...p, current: v })); setPwError(''); }}
          show={showPw.current}
          onToggle={() => setShowPw(s => ({ ...s, current: !s.current }))}
        />
        <PwField
          id="next"
          isRTL={isRTL}
          label={t('profileNewPassword')}
          value={pw.next}
          onChange={v => { setPw(p => ({ ...p, next: v })); setPwError(''); }}
          show={showPw.next}
          onToggle={() => setShowPw(s => ({ ...s, next: !s.next }))}
        />
        {pw.next && (
          <div className="space-y-1.5">
            <div className="flex gap-1">
              {[1, 2, 3].map(i => (
                <div key={`profile-pw-strength-${i}`} className={cn('h-1.5 flex-1 rounded-full transition-colors', strength >= i ? strengthColor(strength) : 'bg-muted')} />
              ))}
            </div>
            <p className={cn('text-xs font-medium', strengthTextClass)}>
              {['', t('profilePasswordWeak'), t('profilePasswordMedium'), t('profilePasswordStrong')][strength]}
            </p>
          </div>
        )}
        <PwField
          id="confirm"
          isRTL={isRTL}
          label={t('profileConfirmPassword')}
          value={pw.confirm}
          onChange={v => { setPw(p => ({ ...p, confirm: v })); setPwError(''); }}
          show={showPw.confirm}
          onToggle={() => setShowPw(s => ({ ...s, confirm: !s.confirm }))}
        />
        {pw.confirm && pw.next && (
          <p className={cn('text-xs flex items-center gap-1', passwordsMatch ? 'text-success' : 'text-destructive')}>
            {passwordsMatch ? (
              <>
                <Check size={11} />
                {t('profilePasswordsMatch')}
              </>
            ) : (
              <>
                <AlertCircle size={11} />
                {t('profilePasswordsMismatch')}
              </>
            )}
          </p>
        )}
        {pwError && (
          <p className="text-xs text-destructive flex items-center gap-1">
            <AlertCircle size={11} /> {pwError}
          </p>
        )}
        <Button variant="outline" onClick={changePassword} disabled={savingPw || !pw.current || !pw.next || !pw.confirm} className="w-full gap-2 sm:w-auto">
          {savingPw ? t('profileChangingPassword') : t('profileChangePassword')}
        </Button>
      </section>
      </div>
    </div>
  );
}
