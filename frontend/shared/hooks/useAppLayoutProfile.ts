import { useEffect, useMemo, useState } from 'react';
import { logError } from '@shared/lib/logger';
import { profileService } from '@services/profileService';

type LayoutProfile = {
  name: string | null;
  avatarUrl: string | null;
};

const EMPTY_PROFILE: LayoutProfile = { name: null, avatarUrl: null };

export function useAppLayoutProfile(userId: string | undefined, email: string | undefined) {
  const [profile, setProfile] = useState<LayoutProfile>(EMPTY_PROFILE);

  useEffect(() => {
    let isCurrentUser = true;
    setProfile(EMPTY_PROFILE);
    if (!userId) return () => { isCurrentUser = false; };

    profileService.getProfile(userId)
      .then((row) => {
        if (!isCurrentUser) return;
        setProfile({
          name: row?.name ?? null,
          avatarUrl: row?.avatar_url ?? null,
        });
      })
      .catch((error: unknown) => {
        if (isCurrentUser) logError('[AppLayout] getProfile failed', error);
      });

    return () => { isCurrentUser = false; };
  }, [userId]);

  return useMemo(() => {
    const displayEmail = email ?? '';
    const displayName = profile.name || displayEmail.split('@')[0];
    return {
      displayEmail,
      displayName,
      initials: displayName.charAt(0).toUpperCase(),
      avatarUrl: profile.avatarUrl,
    };
  }, [email, profile]);
}
