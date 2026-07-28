import { describe, expect, it, vi } from 'vitest';
import { supabase } from '@services/supabase/client';
import { hybridRuleService } from './hybridRuleService';

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: vi.fn(),
  },
}));

describe('hybridRuleService', () => {
  describe('getAll', () => {
    it('fetches hybrid rules with joined app names', async () => {
      const mockRules = [{ id: 'rule-1', app_id: 'app-1', apps: { name: 'ToYou' } }];
      const mockOrder = vi.fn().mockResolvedValue({ data: mockRules, error: null });
      const mockSelect = vi.fn().mockReturnValue({ order: mockOrder });
      vi.mocked(supabase.from).mockReturnValue({ select: mockSelect } as never);

      const res = await hybridRuleService.getAll();
      expect(res).toEqual(mockRules);
    });
  });

  describe('getByAppId', () => {
    it('fetches single rule by appId', async () => {
      const mockRule = { id: 'rule-1', app_id: 'app-1' };
      const mockMaybeSingle = vi.fn().mockResolvedValue({ data: mockRule, error: null });
      const mockEq = vi.fn().mockReturnValue({ maybeSingle: mockMaybeSingle });
      const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
      vi.mocked(supabase.from).mockReturnValue({ select: mockSelect } as never);

      const res = await hybridRuleService.getByAppId('app-1');
      expect(res).toEqual(mockRule);
    });
  });

  describe('delete', () => {
    it('deletes hybrid rule by appId', async () => {
      const mockEq = vi.fn().mockResolvedValue({ error: null });
      const mockDelete = vi.fn().mockReturnValue({ eq: mockEq });
      vi.mocked(supabase.from).mockReturnValue({ delete: mockDelete } as never);

      await expect(hybridRuleService.delete('app-1')).resolves.not.toThrow();
    });
  });
});
