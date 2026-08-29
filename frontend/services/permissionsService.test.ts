import { describe, expect, it, vi } from 'vitest';
import { supabase } from '@services/supabase/client';
import { permissionsService } from './permissionsService';

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: vi.fn(),
  },
}));

describe('permissionsService', () => {
  describe('getUserPermissions', () => {
    it('fetches and maps permission keys to PagePermission objects', async () => {
      const mockRows = [
        { permission_key: 'orders', can_view: true, can_edit: true, can_delete: false, can_approve: false, can_pay: false },
        { permission_key: 'salaries', can_view: true, can_edit: true, can_delete: true, can_approve: true, can_pay: true },
      ];

      const mockEq = vi.fn().mockResolvedValue({ data: mockRows, error: null });
      const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
      vi.mocked(supabase.from).mockReturnValue({ select: mockSelect } as never);

      const map = await permissionsService.getUserPermissions('user-123');

      expect(map.orders).toEqual({
        can_view: true,
        can_edit: true,
        can_delete: false,
        can_approve: false,
        can_pay: false,
      });

      expect(map.salaries).toEqual({
        can_view: true,
        can_edit: true,
        can_delete: true,
        can_approve: true,
        can_pay: true,
      });
    });
  });
});
