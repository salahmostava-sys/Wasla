import { useQuery } from '@tanstack/react-query';
import { settingsHubService } from '@services/settingsHubService';
import { authQueryUserId } from '@shared/hooks/useAuthQueryGate';
import { settingsQueryKeys } from '@shared/lib/queryKeys/settings';

export function useAppLayoutProfile(userId: string | undefined, email: string | undefined) {
  const { data: profile } = useQuery({
    queryKey: settingsQueryKeys.profile(authQueryUserId(userId)),
    queryFn: () => userId ? settingsHubService.getProfileByUserId(userId) : Promise.resolve(null),
    enabled: Boolean(userId),
    staleTime: 5 * 60_000,
  });
  const displayEmail = email ?? '';
  const displayName = profile?.name || displayEmail.split('@')[0];
  return {
    displayEmail,
    displayName,
    initials: displayName.charAt(0).toUpperCase(),
    avatarUrl: profile?.avatar_url ?? null,
  };
}
