import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fromMock, rpcMock, getSessionMock, uploadMock, getPublicUrlMock, updatePasswordMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  rpcMock: vi.fn(),
  getSessionMock: vi.fn(),
  uploadMock: vi.fn(),
  getPublicUrlMock: vi.fn(),
  updatePasswordMock: vi.fn(),
}));

vi.mock('@services/supabase/client', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
    auth: {
      getSession: getSessionMock,
    },
    storage: {
      from: vi.fn().mockReturnValue({
        upload: uploadMock,
        getPublicUrl: getPublicUrlMock,
      })
    }
  },
}));


vi.mock('@services/authService', () => ({
  authService: {
    updatePassword: updatePasswordMock,
  }
}));

import { settingsHubService } from './settingsHubService';

describe('settingsHubService', () => {
  let tableMocks: Record<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    tableMocks = {};
    fromMock.mockImplementation((table: string) => {
      const mockObj = tableMocks[table] ?? { data: null, error: null };
      const p: any = Promise.resolve(mockObj);
              p.select = vi.fn().mockReturnValue(p);
              p.insert = vi.fn().mockReturnValue(p);
              p.update = vi.fn().mockReturnValue(p);
              p.delete = vi.fn().mockReturnValue(p);
              p.eq = vi.fn().mockReturnValue(p);
              p.gte = vi.fn().mockReturnValue(p);
              p.not = vi.fn().mockReturnValue(p);
              p.in = vi.fn().mockReturnValue(p);
              p.or = vi.fn().mockReturnValue(p);
              p.order = vi.fn().mockReturnValue(p);
              p.limit = vi.fn().mockReturnValue(p);
              p.range = vi.fn().mockReturnValue(p);
              p.maybeSingle = vi.fn().mockResolvedValue(mockObj);
              p.single = vi.fn().mockResolvedValue(mockObj);
              return p;
    });
  });

  describe('getCurrentUserId', () => {
    it('returns the user id when session exists', async () => {
      getSessionMock.mockResolvedValueOnce({ data: { session: { user: { id: 'user-1' } } }, error: null });
      const result = await settingsHubService.getCurrentUserId();
      expect(result).toBe('user-1');
    });

    it('returns null when there is no user', async () => {
      getSessionMock.mockResolvedValueOnce({ data: { session: null }, error: null });
      const result = await settingsHubService.getCurrentUserId();
      expect(result).toBeNull();
    });

    it('throws error when session fetch fails', async () => {
      getSessionMock.mockResolvedValueOnce({ data: null, error: new Error('auth failed') });
      await expect(settingsHubService.getCurrentUserId()).rejects.toThrow('auth failed');
    });
  });

  describe('getAuditLogs', () => {
    it('returns the requested page with an exact total count', async () => {
      const selectMock = vi.fn();
      const rangeMock = vi.fn();
      const gteMock = vi.fn();
      const orMock = vi.fn();
      fromMock.mockImplementation(() => {
        const p: any = Promise.resolve({ data: [{ id: 1 }], count: 1, error: null });
                p.select = selectMock.mockReturnValue(p);
                p.order = vi.fn().mockReturnValue(p);
                p.range = rangeMock.mockReturnValue(p);
                p.eq = vi.fn().mockReturnValue(p);
                p.gte = gteMock.mockReturnValue(p);
                p.or = orMock.mockReturnValue(p);
                return p;
      });
      const res = await settingsHubService.getAuditLogs(0, 10, 'INSERT', 'employees', 'test', 'user-1');
      expect(res.rows).toHaveLength(1);
      expect(selectMock).toHaveBeenCalledWith('*', { count: 'exact' });
      expect(gteMock).toHaveBeenCalledWith('created_at', expect.any(String));
      expect(rangeMock).toHaveBeenCalledWith(0, 10);
      expect(orMock).toHaveBeenCalledWith(expect.stringContaining('new_value->>name.ilike.%test%'));
      expect(orMock).toHaveBeenCalledWith(expect.stringContaining('new_value->>letter_number.ilike.%test%'));
      expect(orMock.mock.calls[0][0]).not.toContain('record_id.ilike');
    });

    it('keeps the original log readable until the combined view is deployed', async () => {
      tableMocks.activity_log_entries = { error: { code: 'PGRST205' } };
      tableMocks.audit_log = { data: [{ id: 'old-event' }], count: 1, error: null };

      const result = await settingsHubService.getAuditLogs(0, 24, 'all', 'all', '');

      expect(result.rows).toEqual([{ id: 'old-event' }]);
      expect(result.total).toBe(1);
    });
  });

  describe('getAuditProfilesByIds', () => {
    it('returns profiles', async () => {
      tableMocks.profiles = { data: [{ id: 'user-1', name: 'Test' }], error: null };
      const res = await settingsHubService.getAuditProfilesByIds(['user-1']);
      expect(res).toHaveLength(1);
    });
  });

  describe('getAuditReferenceLabels', () => {
    it('returns readable labels for employee and app ids', async () => {
      tableMocks.employees = { data: [{ id: 'employee-1', name: 'Ahmed' }], error: null };
      tableMocks.apps = { data: [{ id: 'app-1', name: 'HungerStation' }], error: null };

      const res = await settingsHubService.getAuditReferenceLabels({
        employeeIds: ['employee-1'],
        appIds: ['app-1'],
      });

      expect(res).toEqual({
        'employee-1': 'Ahmed',
        'app-1': 'HungerStation',
      });
    });
  });

  describe('getAuditUsers', () => {
    it('returns all profiles sorted alphabetically', async () => {
      fromMock.mockImplementation((table: string) => {
        expect(table).toBe('profiles');
        return {
          select: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({ data: [{ id: 'user-1', name: 'Z' }, { id: 'user-2', name: 'A' }], error: null }),
        };
      });
      const res = await settingsHubService.getAuditUsers();
      expect(res[0].name).toBe('A');
    });
  });

  describe('getAuditLogsForExport', () => {
    it('returns formatted export rows', async () => {
      fromMock.mockImplementation((table: string) => {
        if (table === 'activity_log_entries') {
          return {
             select: vi.fn().mockReturnThis(),
             gte: vi.fn().mockReturnThis(),
             order: vi.fn().mockReturnThis(),
             limit: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              or: vi.fn().mockReturnThis(),
              then: (resolve: (value: unknown) => void) => resolve({ data: [{ id: 1, user_id: 'user-1' }], count: 1, error: null })
          };
        }
        return {
           select: vi.fn().mockReturnThis(),
           in: vi.fn().mockResolvedValue({ data: [{ id: 'user-1', name: 'Admin', email: 'admin@test.com' }], error: null })
        };
      });
      const res = await settingsHubService.getAuditLogsForExport();
      expect(res.rows[0].user_name).toBe('Admin');
       expect(res.truncated).toBe(false);
    });
  });

  it('applies every export filter and reports when more than 2000 results match', async () => {
    const query = {
      select: vi.fn().mockReturnThis(), gte: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(), or: vi.fn().mockReturnThis(),
      then: (resolve: (value: unknown) => void) => resolve({ data: [{ id: 1, user_id: null }], count: 2001, error: null }),
    };
    fromMock.mockReturnValue(query);
    const exported = await settingsHubService.getAuditLogsForExport('INSERT', 'employees', 'rider', 'user-1');
    expect(query.eq).toHaveBeenCalledWith('action', 'INSERT');
    expect(query.eq).toHaveBeenCalledWith('table_name', 'employees');
    expect(query.eq).toHaveBeenCalledWith('user_id', 'user-1');
    expect(query.or).toHaveBeenCalledWith(expect.stringContaining('rider'));
    expect(exported.truncated).toBe(true);
  });

  describe('getProfileByUserId', () => {
    it('returns profile', async () => {
      tableMocks.profiles = { data: { name: 'Admin' }, error: null };
      const res = await settingsHubService.getProfileByUserId('user-1');
      expect(res).toEqual({ name: 'Admin' });
    });
  });

  describe('uploadAvatar and updateProfileByUserId', () => {
    it('uploads avatar and updates profile', async () => {
      uploadMock.mockResolvedValueOnce({ data: { path: 'avatar.png' }, error: null });
      tableMocks.profiles = { error: null };
      
      const file = new File([''], 'avatar.png', { type: 'image/png' });
      const res = await settingsHubService.uploadAvatar('avatar.png', file);
      expect(res.path).toBe('avatar.png');

      await settingsHubService.updateProfileByUserId('user-1', { name: 'Admin' });
      expect(fromMock).toHaveBeenCalledWith('profiles');
    });
    
    it('throws error for invalid path', async () => {
      const file = new File([''], 'avatar.png', { type: 'image/png' });
      await expect(settingsHubService.uploadAvatar('../avatar.png', file)).rejects.toThrow();
    });
    
    it('throws error for invalid file type', async () => {
      const file = new File([''], 'avatar.txt', { type: 'text/plain' });
      await expect(settingsHubService.uploadAvatar('avatar.txt', file)).rejects.toThrow();
    });
  });

  describe('getAvatarPublicUrl', () => {
    it('returns URL', () => {
      getPublicUrlMock.mockReturnValueOnce({ data: { publicUrl: 'http://test' } });
      const res = settingsHubService.getAvatarPublicUrl('avatar.png');
      expect(res.data.publicUrl).toBe('http://test');
    });

    it('rejects traversal paths', () => {
      expect(() => settingsHubService.getAvatarPublicUrl('../avatar.png')).toThrow();
      expect(getPublicUrlMock).not.toHaveBeenCalled();
    });
  });

  describe('updatePassword', () => {
    it('delegates password update to auth service', async () => {
      await settingsHubService.updatePassword('password');
      expect(updatePasswordMock).toHaveBeenCalledWith('password');
    });
  });

  describe('trade register access', () => {
    it('reads the settings projection through the protected RPC', async () => {
      const row = {
        id: 't1',
        name: 'Wasla',
        employer_iban: 'SA0000000000000000000000',
        employer_bank_code: '80',
      };
      rpcMock.mockResolvedValueOnce({ data: [row], error: null });

      const result = await settingsHubService.getTradeRegisterForSettings();

      expect(result).toEqual(row);
      expect(rpcMock).toHaveBeenCalledWith('get_trade_register_for_settings');
    });

    it('reads only the WPS projection through the protected RPC', async () => {
      const row = {
        name: 'Wasla',
        mol_establishment_number: '7000000000',
        employer_iban: 'SA0000000000000000000000',
        employer_bank_code: '80',
      };
      rpcMock.mockResolvedValueOnce({ data: [row], error: null });

      const result = await settingsHubService.getTradeRegisterForWps();

      expect(result).toEqual(row);
      expect(rpcMock).toHaveBeenCalledWith('get_trade_register_for_wps');
    });
  });

  describe('getCompanyBranding', () => {
    it('returns public establishment fields from the protected RPC', async () => {
      rpcMock.mockResolvedValueOnce({
        data: [{
          name: 'Wasla Company',
          name_en: 'Wasla Co.',
          mol_establishment_number: '7000000000',
          cr_number: '1010000000',
          tax_number: '300000000000003',
          address: 'Riyadh',
        }],
        error: null,
      });

      const branding = await settingsHubService.getCompanyBranding();

      expect(branding).toEqual({
        name: 'Wasla Company',
        name_en: 'Wasla Co.',
        mol_establishment_number: '7000000000',
        cr_number: '1010000000',
        tax_number: '300000000000003',
        address: 'Riyadh',
      });
    });
  });

  describe('uploadCompanyLogo', () => {
    it('uploads logo', async () => {
      uploadMock.mockResolvedValueOnce({ data: { path: 'logo.png' }, error: null });
      const file = new File([''], 'logo.png', { type: 'image/png' });
      const res = await settingsHubService.uploadCompanyLogo('logo.png', file);
      expect(res.path).toBe('logo.png');
    });

    it('rejects SVG logos before uploading', async () => {
      const file = new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'logo.svg', { type: 'image/svg+xml' });
      await expect(settingsHubService.uploadCompanyLogo('logo.svg', file)).rejects.toThrow();
      expect(uploadMock).not.toHaveBeenCalled();
    });
  });

  describe('getCompanyLogoPublicUrl', () => {
    it('returns URL', () => {
      getPublicUrlMock.mockReturnValueOnce({ data: { publicUrl: 'http://logo' } });
      const res = settingsHubService.getCompanyLogoPublicUrl('logo.png');
      expect(res.data.publicUrl).toBe('http://logo');
    });

    it('rejects absolute paths', () => {
      expect(() => settingsHubService.getCompanyLogoPublicUrl('/logo.png')).toThrow();
      expect(getPublicUrlMock).not.toHaveBeenCalled();
    });
  });

  describe('getSystemSettings', () => {
    it('returns settings on success', async () => {
      tableMocks.system_settings = { data: { project_name_en: 'Test' }, error: null };
      const result = await settingsHubService.getSystemSettings();
      expect(result).toEqual({ project_name_en: 'Test' });
    });
  });

  describe('saveSystemSettings', () => {
    it('updates existing settings if settingsId provided', async () => {
      tableMocks.system_settings = { error: null };
      fromMock.mockReturnValue({
        update: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({ error: null })
      });
      await settingsHubService.saveSystemSettings('id-1', {
        project_name_ar: 'test', project_name_en: 'test', default_language: 'ar', logo_url: null, iqama_alert_days: 90
      });
      expect(fromMock).toHaveBeenCalledWith('system_settings');
    });

    it('inserts new settings if settingsId is null', async () => {
      tableMocks.system_settings = { error: null };
      fromMock.mockReturnValue({
        insert: vi.fn().mockResolvedValue({ error: null })
      });
      await settingsHubService.saveSystemSettings(null, {
        project_name_ar: 'test', project_name_en: 'test', default_language: 'ar', logo_url: null, iqama_alert_days: 90
      });
      expect(fromMock).toHaveBeenCalledWith('system_settings');
    });
  });

  describe('updateSystemLogo', () => {
    it('updates system logo', async () => {
      tableMocks.system_settings = { error: null };
      fromMock.mockReturnValue({
        update: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({ error: null })
      });
      await settingsHubService.updateSystemLogo('s1', 'logo.png');
      expect(fromMock).toHaveBeenCalledWith('system_settings');
    });
  });

  describe('updateTradeRegister', () => {
    it('updates register', async () => {
      tableMocks.trade_registers = { error: null };
      fromMock.mockReturnValue({
        update: vi.fn().mockReturnThis(),
        eq: vi.fn().mockResolvedValue({ error: null })
      });
      await settingsHubService.updateTradeRegister('t1', { value: 1 });
      expect(fromMock).toHaveBeenCalledWith('trade_registers');
    });
  });

  describe('createTradeRegister', () => {
    it('creates register', async () => {
      tableMocks.trade_registers = { data: { id: 't1' }, error: null };
      const res = await settingsHubService.createTradeRegister({ value: 1 });
      expect(res).toEqual({ id: 't1' });
    });
  });

  describe('exportTableRows', () => {
    it('exports allowed tables correctly', async () => {
      tableMocks.employees = { data: [{ id: 1 }], error: null };
      const result = await settingsHubService.exportTableRows('employees');
      expect(fromMock).toHaveBeenCalledWith('employees');
      expect(result).toEqual([{ id: 1 }]);
    });

    it('paginates large exports', async () => {
      const page1 = Array.from({ length: 1000 }, (_, i) => ({ id: i }));
      const page2 = [{ id: 1000 }];
      let call = 0;
      fromMock.mockImplementation((_table: string) => {
        const mockObj = call === 0
          ? { data: page1, error: null }
          : { data: page2, error: null };
        call += 1;
        const p: any = Promise.resolve(mockObj);
        p.select = vi.fn().mockReturnValue(p);
        p.order = vi.fn().mockReturnValue(p);
        p.range = vi.fn().mockReturnValue(p);
        return p;
      });
      const result = await settingsHubService.exportTableRows('employees');
      expect(result).toHaveLength(1001);
    });

    it('orders by a unique column before ranging over each page', async () => {
      // Regression: this paginated with .range() and NO ORDER BY at all, so
      // Postgres had no stable row order between two page queries and a
      // backup/restore export could silently duplicate or skip rows.
      const orderCalls: unknown[][] = [];
      const rangeCalls: unknown[][] = [];
      fromMock.mockImplementation((_table: string) => {
        const mockObj = { data: [{ id: 1 }], error: null };
        const p: any = Promise.resolve(mockObj);
        p.select = vi.fn().mockReturnValue(p);
        p.order = vi.fn((...args: unknown[]) => { orderCalls.push(args); return p; });
        p.range = vi.fn((...args: unknown[]) => { rangeCalls.push(args); return p; });
        return p;
      });

      await settingsHubService.exportTableRows('employees');

      expect(orderCalls).toEqual([['id']]);
      expect(rangeCalls).toEqual([[0, 999]]);
    });

    it('throws for disallowed tables', async () => {
      await expect(settingsHubService.exportTableRows('secrets_table')).rejects.toThrow('Table is not allowed for export');
    });

    it('does not expose trade registers through generic table exports', async () => {
      await expect(settingsHubService.exportTableRows('trade_registers')).rejects.toThrow('Table is not allowed for export');
    });
  });
});
