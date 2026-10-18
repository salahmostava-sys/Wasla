import { describe, expect, it, vi } from 'vitest';
import { supabase } from '@services/supabase/client';
import { userPermissionService } from './userPermissionService';

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: vi.fn(),
  },
}));

describe('userPermissionService', () => {
  describe('getProfiles', () => {
    it('returns ordered user profiles list', async () => {
      const mockProfiles = [{ id: 'p1', name: 'أحمد', email: 'ahmed@wasla.sa', is_active: true }];
      const mockOrder = vi.fn().mockResolvedValue({ data: mockProfiles, error: null });
      const mockSelect = vi.fn().mockReturnValue({ order: mockOrder });
      vi.mocked(supabase.from).mockReturnValue({ select: mockSelect } as never);

      const res = await userPermissionService.getProfiles();
      expect(res).toEqual(mockProfiles);
    });
  });

  describe('getUserRoles', () => {
    it('returns user roles list', async () => {
      const mockRoles = [{ id: 'r1', user_id: 'p1', role: 'admin' }];
      const mockSelect = vi.fn().mockResolvedValue({ data: mockRoles, error: null });
      vi.mocked(supabase.from).mockReturnValue({ select: mockSelect } as never);

      const res = await userPermissionService.getUserRoles();
      expect(res).toEqual(mockRoles);
    });
  });

  describe('upsertRole', () => {
    it('updates an existing role for an admin and detects zero rows hidden by RLS', async () => {
      const maybeSingle = vi.fn().mockResolvedValue({ data: { id: 'r1' }, error: null });
      const select = vi.fn().mockResolvedValueOnce({ data: [{ id: 'r1' }], error: null })
        .mockResolvedValueOnce({ data: [], error: null });
      const update = vi.fn().mockReturnValue({ eq: () => ({ select }) });
      vi.mocked(supabase.from).mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle }) }), update } as never);
      await expect(userPermissionService.upsertRole('u1', 'finance')).resolves.toBeUndefined();
      await expect(userPermissionService.upsertRole('u1', 'finance')).rejects.toThrow('Role change not permitted');
      expect(update).toHaveBeenCalledWith({ role: 'finance' });
    });
  });

  describe('upsertPermission & deletePermission', () => {
    it('upserts user permission with onConflict clause', async () => {
      const mockUpsert = vi.fn().mockResolvedValue({ error: null });
      vi.mocked(supabase.from).mockReturnValue({ upsert: mockUpsert } as never);

      await expect(
        userPermissionService.upsertPermission('u1', 'orders', {
          can_view: true,
          can_edit: false,
          can_delete: false,
        })
      ).resolves.not.toThrow();

      expect(mockUpsert).toHaveBeenCalledWith(
        {
          user_id: 'u1',
          permission_key: 'orders',
          can_view: true,
          can_edit: false,
          can_delete: false,
          can_approve: false,
          can_pay: false,
        },
        { onConflict: 'user_id,permission_key' }
      );
    });

    it('deletes permission by userId and permissionKey', async () => {
      const mockSecondEq = vi.fn().mockResolvedValue({ error: null });
      const mockFirstEq = vi.fn().mockReturnValue({ eq: mockSecondEq });
      const mockDelete = vi.fn().mockReturnValue({ eq: mockFirstEq });
      vi.mocked(supabase.from).mockReturnValue({ delete: mockDelete } as never);

      await expect(userPermissionService.deletePermission('u1', 'orders')).resolves.not.toThrow();
    });
  });
});
