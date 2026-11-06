import React from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@app/providers/AuthContext';
import { usePagePresence } from '@shared/hooks/usePagePresence';
import { PresenceAvatars } from '@shared/components/PresenceAvatars';
import { useMediaQuery } from '@shared/hooks/useMediaQuery';

/** Tailwind's `xl` breakpoint — the header shows the avatars only from here up. */
export const PRESENCE_AVATARS_QUERY = '(min-width: 1280px)';

/**
 * A dedicated wrapper component for tracking and displaying global presence.
 * By isolating this hook in a separate component, we prevent the `AppLayout` 
 * (and by extension the entire application subtree) from re-rendering every time
 * a user's presence state syncs from Supabase.
 */
export const GlobalPresenceAvatars = React.memo(() => {
  const { role, user } = useAuth();
  const location = useLocation();
  // The presence channel stays joined at every width: this component is the only place
  // the current user's own global presence is broadcast, so other people still see a
  // phone user online. Only the avatar list is skipped where the header hides it.
  const { onlineUsers } = usePagePresence('global', location.pathname);
  const showAvatars = useMediaQuery(PRESENCE_AVATARS_QUERY, true);
  if (!showAvatars) return null;

  const filteredUsers = onlineUsers.filter(u => u.userId !== user?.id);

  return (
    <PresenceAvatars 
      users={filteredUsers} 
      maxVisible={4} 
      isAdmin={role === 'admin'} 
    />
  );
});
