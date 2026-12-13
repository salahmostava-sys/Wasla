import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { callServerFunctionMock, logErrorMock } = vi.hoisted(() => ({
  callServerFunctionMock: vi.fn(),
  logErrorMock: vi.fn(),
}));

vi.mock('@services/serverFunction', () => ({
  callServerFunction: callServerFunctionMock,
}));

vi.mock('@shared/lib/logger', () => ({
  logError: logErrorMock,
}));

type AiService = (typeof import('./aiService'))['aiService'];

async function loadAiService(backendUrl: string | undefined): Promise<AiService> {
  vi.resetModules();
  vi.stubEnv('VITE_AI_BACKEND_URL', backendUrl);
  const module = await import('./aiService');
  return module.aiService;
}

const CONFIGURED_URL = 'http://localhost:8000';

describe('aiService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    callServerFunctionMock.mockResolvedValue({});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe('backend configuration gate', () => {
    it.each([
      ['URL configured', CONFIGURED_URL, true],
      ['"none" sentinel', 'none', false],
      ['empty string', '', false],
      ['undefined', undefined, false],
      ['URL containing "none"', 'https://none.example.com', true],
    ])('treats %s as configured=%s', async (_label, url, expected) => {
      const svc = await loadAiService(url);
      expect(svc.isConfigured()).toBe(expected);
    });

    it('freezes the decision at construction, ignoring later env changes', async () => {
      const svc = await loadAiService(CONFIGURED_URL);
      vi.stubEnv('VITE_AI_BACKEND_URL', 'none');

      expect(svc.isConfigured()).toBe(true);
      await svc.analyzeSalary(3500, 480, 250);
      expect(callServerFunctionMock).toHaveBeenCalledTimes(1);
    });

    it('rejects without reaching the server and logs when unconfigured', async () => {
      const svc = await loadAiService('none');

      await expect(svc.analyzeSalary(1, 1, 1)).rejects.toThrow('AI backend is not configured');
      expect(callServerFunctionMock).not.toHaveBeenCalled();
      expect(logErrorMock).toHaveBeenCalledWith('[AIService] analyzeSalary failed', expect.any(Error));
    });
  });

  describe('analyzeSalary', () => {
    it('posts mapped { base_salary, orders, bonus } to /analyze via ai-analytics and returns response verbatim', async () => {
      const svc = await loadAiService(CONFIGURED_URL);
      const backendBody = { expected_salary: 4100, risk: 'underpaid', diff_percent: -14.6 };
      callServerFunctionMock.mockResolvedValue(backendBody);

      const result = await svc.analyzeSalary(3500, 480, 250);

      expect(callServerFunctionMock).toHaveBeenCalledWith('ai-analytics', {
        path: '/analyze',
        payload: { base_salary: 3500, orders: 480, bonus: 250 },
      });
      expect(result).toBe(backendBody);
    });

    it('rethrows original error and forwards it to logError', async () => {
      const svc = await loadAiService(CONFIGURED_URL);
      const failure = new Error('ai backend unreachable');
      callServerFunctionMock.mockRejectedValue(failure);

      await expect(svc.analyzeSalary(3500, 480, 250)).rejects.toBe(failure);
      expect(logErrorMock).toHaveBeenCalledWith('[AIService] analyzeSalary failed', failure);
    });
  });
});
