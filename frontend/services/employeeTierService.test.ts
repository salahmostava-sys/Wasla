import { describe, expect, it, vi } from 'vitest';
import { supabase } from '@services/supabase/client';
import { employeeTierService } from './employeeTierService';

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: vi.fn(),
  },
}));

describe('employeeTierService', () => {
  describe('getTiers', () => {
    it('returns ordered employee tiers list', async () => {
      const mockTiers = [{ id: 'tier-1', sim_number: '0500000000' }];
      const mockRange = vi.fn().mockResolvedValue({ data: mockTiers, error: null });
      const mockOrderId = vi.fn().mockReturnValue({ range: mockRange });
      const mockOrderCreated = vi.fn().mockReturnValue({ order: mockOrderId });
      const mockSelect = vi.fn().mockReturnValue({ order: mockOrderCreated });
      vi.mocked(supabase.from).mockReturnValue({ select: mockSelect } as never);

      const res = await employeeTierService.getTiers();
      expect(res).toEqual(mockTiers);
    });
  });

  describe('createTier & updateTier & deleteTier', () => {
    it('creates tier record', async () => {
      const newTier = { sim_number: '0511111111', package_type: 'Unlimited' };
      const mockInsert = vi.fn().mockResolvedValue({ data: [newTier], error: null });
      vi.mocked(supabase.from).mockReturnValue({ insert: mockInsert } as never);

      const res = await employeeTierService.createTier(newTier);
      expect(res).toEqual([newTier]);
    });

    it('updates tier record by id', async () => {
      const mockEq = vi.fn().mockResolvedValue({ data: [{ id: 't1' }], error: null });
      const mockUpdate = vi.fn().mockReturnValue({ eq: mockEq });
      vi.mocked(supabase.from).mockReturnValue({ update: mockUpdate } as never);

      const res = await employeeTierService.updateTier('t1', { package_type: 'Tier 2' });
      expect(res).toEqual([{ id: 't1' }]);
    });

    it('deletes tier record by id', async () => {
      const mockEq = vi.fn().mockResolvedValue({ error: null });
      const mockDelete = vi.fn().mockReturnValue({ eq: mockEq });
      vi.mocked(supabase.from).mockReturnValue({ delete: mockDelete } as never);

      await expect(employeeTierService.deleteTier('t1')).resolves.not.toThrow();
    });
  });
});
