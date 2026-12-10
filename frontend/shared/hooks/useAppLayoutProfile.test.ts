import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClientWrapper } from '@shared/test/authedQuerySetup';
import { useQueryClient } from '@tanstack/react-query';
import { settingsQueryKeys } from '@shared/lib/queryKeys/settings';

const { getProfileMock } = vi.hoisted(() => ({ getProfileMock: vi.fn() }));

vi.mock('@services/settingsHubService', () => ({
  settingsHubService: { getProfileByUserId: getProfileMock },
}));

import { useAppLayoutProfile } from './useAppLayoutProfile';

describe('useAppLayoutProfile', () => {
  beforeEach(() => {
    getProfileMock.mockReset();
  });

  it('uses the profile already loaded at sign-in without making another request', () => {
    const wrapper = createQueryClientWrapper();
    const { result: cache } = renderHook(() => useQueryClient(), { wrapper });
    cache.current.setQueryData(settingsQueryKeys.profile('user-1'), { name: 'Sara', avatar_url: null });

    const { result } = renderHook(() => useAppLayoutProfile('user-1', 'account@example.com'), { wrapper });

    expect(result.current.displayName).toBe('Sara');
    expect(getProfileMock).not.toHaveBeenCalled();
  });

  it('uses the account identity while the profile loads, then applies the saved profile', async () => {
    getProfileMock.mockResolvedValue({ name: 'Ø³Ø§Ø±Ø©', avatar_url: 'sara/avatar.png' });
    const { result } = renderHook(() => useAppLayoutProfile('user-1', 'account@example.com'), {
      wrapper: createQueryClientWrapper(),
    });

    expect(result.current.displayName).toBe('account');
    await waitFor(() => expect(result.current.displayName).toBe('Ø³Ø§Ø±Ø©'));
    expect(result.current.avatarUrl).toBe('sara/avatar.png');
  });

  it('does not leak a previous profile into a newly authenticated session', async () => {
    getProfileMock
      .mockResolvedValueOnce({ name: 'Ø§Ù„Ù…Ø³ØªØ®Ø¯Ù… Ø§Ù„Ø£ÙˆÙ„', avatar_url: 'first/avatar.png' })
      .mockResolvedValueOnce({ name: 'Ø§Ù„Ù…Ø³ØªØ®Ø¯Ù… Ø§Ù„Ø«Ø§Ù†ÙŠ', avatar_url: null });
    const { result, rerender } = renderHook(
      ({ userId, email }) => useAppLayoutProfile(userId, email),
      { initialProps: { userId: 'user-1', email: 'first@example.com' }, wrapper: createQueryClientWrapper() },
    );
    await waitFor(() => expect(result.current.displayName).toBe('Ø§Ù„Ù…Ø³ØªØ®Ø¯Ù… Ø§Ù„Ø£ÙˆÙ„'));

    rerender({ userId: 'user-2', email: 'second@example.com' });

    expect(result.current.displayName).toBe('second');
    expect(result.current.avatarUrl).toBeNull();
    await waitFor(() => expect(result.current.displayName).toBe('Ø§Ù„Ù…Ø³ØªØ®Ø¯Ù… Ø§Ù„Ø«Ø§Ù†ÙŠ'));
  });
});
