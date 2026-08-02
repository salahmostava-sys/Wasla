import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayRecord, EmployeeRecord } from './aiService';

/**
 * aiService talks to the FastAPI analytics backend through
 * `callServerFunction('ai-analytics', …)`, not through Supabase — so the mocked
 * seam is that module, following the same `vi.hoisted` + `vi.mock` shape the
 * Supabase-backed service tests use for `@services/supabase/client`.
 */
const { callServerFunctionMock } = vi.hoisted(() => ({
  callServerFunctionMock: vi.fn(),
}));

vi.mock('@services/serverFunction', () => ({
  callServerFunction: callServerFunctionMock,
}));

type AiService = (typeof import('./aiService'))['aiService'];

/**
 * The singleton reads `import.meta.env.VITE_AI_BACKEND_URL` once, in its
 * constructor. Re-reading the flag therefore requires re-evaluating the module,
 * so every test loads its own instance with the env it wants.
 */
async function loadAiService(backendUrl: string | undefined): Promise<AiService> {
  vi.resetModules();
  vi.stubEnv('VITE_AI_BACKEND_URL', backendUrl);
  const module = await import('./aiService');
  return module.aiService;
}

const CONFIGURED_URL = 'http://localhost:8000';

/** The `{ path, payload }` envelope handed to the `ai-analytics` server function. */
function lastEnvelope(): { functionName: string; path: string; payload: Record<string, unknown> } {
  const call = callServerFunctionMock.mock.calls.at(-1);
  if (!call) throw new Error('callServerFunction was never called');
  const body = call[1] as { path: string; payload: Record<string, unknown> };
  return { functionName: call[0] as string, path: body.path, payload: body.payload };
}

const history: DayRecord[] = [
  { date: '2026-07-01', orders: 31, app_name: 'jahez', employee_id: 'emp-1', employee_name: 'أحمد' },
  { date: '2026-07-02', orders: 44, app_name: 'hungerstation', employee_id: 'emp-1', employee_name: 'أحمد' },
];

const employees: EmployeeRecord[] = [
  {
    employee_id: 'emp-1',
    employee_name: 'أحمد',
    total_orders: 480,
    attendance_days: 25,
    error_count: 2,
    late_days: 1,
    salary: 3500,
    avg_orders_per_day: 19.2,
  },
];

const anomalyParams = {
  employee_id: 'emp-1',
  employee_name: 'أحمد',
  current_salary: 3500,
  expected_salary_min: 3000,
  expected_salary_max: 4200,
  monthly_orders: 480,
  previous_month_orders: 510,
  deductions: 150,
  deduction_reasons: ['late'],
};

/** Every public analytics call, with the endpoint it is supposed to hit. */
const endpoints: Array<{ method: string; path: string; call: (svc: AiService) => Promise<unknown> }> = [
  {
    method: 'predictSalary',
    path: '/predict-salary',
    call: (svc) => svc.predictSalary({ current_orders: 300, days_passed: 12, avg_order_value: 7.5 }),
  },
  { method: 'bestEmployees', path: '/best-employee', call: (svc) => svc.bestEmployees(employees, 3) },
  { method: 'analyzeSalary', path: '/analyze', call: (svc) => svc.analyzeSalary(3500, 480, 250) },
  { method: 'predictOrders', path: '/predict-orders', call: (svc) => svc.predictOrders(history) },
  { method: 'bestDriver', path: '/best-driver', call: (svc) => svc.bestDriver(history) },
  { method: 'topPlatform', path: '/top-platform', call: (svc) => svc.topPlatform(history) },
  { method: 'smartAlerts', path: '/smart-alerts', call: (svc) => svc.smartAlerts(history) },
  { method: 'detectAnomalies', path: '/detect-anomalies', call: (svc) => svc.detectAnomalies(anomalyParams) },
];

describe('aiService', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    callServerFunctionMock.mockResolvedValue({});
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    vi.unstubAllEnvs();
  });

  describe('backend configuration gate', () => {
    it('is configured when VITE_AI_BACKEND_URL holds a URL', async () => {
      const svc = await loadAiService(CONFIGURED_URL);
      expect(svc.isConfigured()).toBe(true);
    });

    it('treats the literal "none" sentinel as not configured', async () => {
      const svc = await loadAiService('none');
      expect(svc.isConfigured()).toBe(false);
    });

    it('treats an empty VITE_AI_BACKEND_URL as not configured', async () => {
      const svc = await loadAiService('');
      expect(import.meta.env.VITE_AI_BACKEND_URL).toBe('');
      expect(svc.isConfigured()).toBe(false);
    });

    it('is not configured when VITE_AI_BACKEND_URL is absent', async () => {
      const svc = await loadAiService(undefined);
      expect(import.meta.env.VITE_AI_BACKEND_URL).toBeUndefined();
      expect(svc.isConfigured()).toBe(false);
    });

    it('does not treat a value merely containing "none" as unconfigured', async () => {
      const svc = await loadAiService('https://none.example.com');
      expect(svc.isConfigured()).toBe(true);
    });

    it('freezes the decision at construction, so later env changes are ignored', async () => {
      const svc = await loadAiService(CONFIGURED_URL);
      vi.stubEnv('VITE_AI_BACKEND_URL', 'none');

      expect(svc.isConfigured()).toBe(true);
      await svc.topPlatform(history);
      expect(callServerFunctionMock).toHaveBeenCalledTimes(1);
    });

    it.each(endpoints)(
      '$method rejects without reaching the server when the backend is unconfigured',
      async ({ call }) => {
        const svc = await loadAiService(undefined);

        await expect(call(svc)).rejects.toThrow('AI backend is not configured');
        expect(callServerFunctionMock).not.toHaveBeenCalled();
      },
    );

    it('still logs the failing method when the call is blocked by the gate', async () => {
      const svc = await loadAiService('none');

      await expect(svc.analyzeSalary(1, 1, 1)).rejects.toThrow('AI backend is not configured');
      expect(consoleErrorSpy).toHaveBeenCalledWith('[AIService] analyzeSalary failed:', expect.any(Error));
    });
  });

  describe('request envelope', () => {
    it.each(endpoints)('$method posts to $path through the ai-analytics function', async ({ path, call }) => {
      const svc = await loadAiService(CONFIGURED_URL);

      await call(svc);

      const envelope = lastEnvelope();
      expect(envelope.functionName).toBe('ai-analytics');
      expect(envelope.path).toBe(path);
      expect(callServerFunctionMock).toHaveBeenCalledTimes(1);
    });

    it('sends exactly two arguments shaped { path, payload }', async () => {
      const svc = await loadAiService(CONFIGURED_URL);

      await svc.topPlatform(history);

      const call = callServerFunctionMock.mock.calls[0];
      expect(call).toHaveLength(2);
      expect(Object.keys(call[1] as object).sort()).toEqual(['path', 'payload']);
    });
  });

  describe('payload mapping', () => {
    it('forwards predictSalary params verbatim without inventing defaults', async () => {
      const svc = await loadAiService(CONFIGURED_URL);

      await svc.predictSalary({ current_orders: 300, days_passed: 12, avg_order_value: 7.5 });

      const { payload } = lastEnvelope();
      expect(payload).toEqual({ current_orders: 300, days_passed: 12, avg_order_value: 7.5 });
      // The optional base_salary / working_days_per_month must stay absent so the
      // FastAPI side applies its own defaults rather than receiving client guesses.
      expect(Object.keys(payload).sort()).toEqual(['avg_order_value', 'current_orders', 'days_passed']);
    });

    it('passes the optional predictSalary fields through when supplied', async () => {
      const svc = await loadAiService(CONFIGURED_URL);

      await svc.predictSalary({
        current_orders: 300,
        days_passed: 12,
        avg_order_value: 7.5,
        base_salary: 2000,
        working_days_per_month: 26,
      });

      expect(lastEnvelope().payload).toEqual({
        current_orders: 300,
        days_passed: 12,
        avg_order_value: 7.5,
        base_salary: 2000,
        working_days_per_month: 26,
      });
    });

    it('renames the bestEmployees limit argument to top_n', async () => {
      const svc = await loadAiService(CONFIGURED_URL);

      await svc.bestEmployees(employees, 3);

      expect(lastEnvelope().payload).toEqual({ employees, top_n: 3 });
    });

    it('sends top_n: 0 rather than a default when bestEmployees is asked for none', async () => {
      const svc = await loadAiService(CONFIGURED_URL);

      await svc.bestEmployees(employees, 0);

      expect(lastEnvelope().payload).toMatchObject({ top_n: 0 });
    });

    it('sends an empty employees list untouched', async () => {
      const svc = await loadAiService(CONFIGURED_URL);

      await svc.bestEmployees([], 5);

      expect(lastEnvelope().payload).toEqual({ employees: [], top_n: 5 });
    });

    it('maps analyzeSalary positional arguments onto base_salary / orders / bonus in order', async () => {
      const svc = await loadAiService(CONFIGURED_URL);

      await svc.analyzeSalary(3500, 480, 250);

      expect(lastEnvelope().payload).toEqual({ base_salary: 3500, orders: 480, bonus: 250 });
    });

    it('defaults predictOrders to a 7-day forecast', async () => {
      const svc = await loadAiService(CONFIGURED_URL);

      await svc.predictOrders(history);

      expect(lastEnvelope().payload).toEqual({ history, forecast_days: 7 });
    });

    it('honours an explicit predictOrders horizon', async () => {
      const svc = await loadAiService(CONFIGURED_URL);

      await svc.predictOrders(history, 14);

      expect(lastEnvelope().payload).toEqual({ history, forecast_days: 14 });
    });

    it('keeps a zero predictOrders horizon instead of falling back to 7', async () => {
      const svc = await loadAiService(CONFIGURED_URL);

      await svc.predictOrders(history, 0);

      expect(lastEnvelope().payload).toEqual({ history, forecast_days: 0 });
    });

    it('defaults bestDriver to the top 5 riders', async () => {
      const svc = await loadAiService(CONFIGURED_URL);

      await svc.bestDriver(history);

      expect(lastEnvelope().payload).toEqual({ history, top_n: 5 });
    });

    it('keeps a zero bestDriver top_n instead of falling back to 5', async () => {
      const svc = await loadAiService(CONFIGURED_URL);

      await svc.bestDriver(history, 0);

      expect(lastEnvelope().payload).toEqual({ history, top_n: 0 });
    });

    it('sends topPlatform history alone, with no extra keys', async () => {
      const svc = await loadAiService(CONFIGURED_URL);

      await svc.topPlatform([]);

      const { payload } = lastEnvelope();
      expect(payload).toEqual({ history: [] });
      expect(Object.keys(payload)).toEqual(['history']);
    });

    it('substitutes an empty thresholds object when smartAlerts gets none', async () => {
      const svc = await loadAiService(CONFIGURED_URL);

      await svc.smartAlerts(history);

      expect(lastEnvelope().payload).toEqual({ history, thresholds: {} });
    });

    it('forwards smartAlerts thresholds, including a zero threshold', async () => {
      const svc = await loadAiService(CONFIGURED_URL);

      await svc.smartAlerts(history, { min_orders: 0, max_error_rate: 0.05 });

      expect(lastEnvelope().payload).toEqual({
        history,
        thresholds: { min_orders: 0, max_error_rate: 0.05 },
      });
    });

    it('forwards the detectAnomalies params object as the whole payload', async () => {
      const svc = await loadAiService(CONFIGURED_URL);

      await svc.detectAnomalies(anomalyParams);

      const { payload } = lastEnvelope();
      expect(payload).toEqual(anomalyParams);
      expect(payload).toBe(anomalyParams);
    });

    it('preserves an empty deduction_reasons list on detectAnomalies', async () => {
      const svc = await loadAiService(CONFIGURED_URL);

      await svc.detectAnomalies({ ...anomalyParams, deductions: 0, deduction_reasons: [] });

      expect(lastEnvelope().payload).toMatchObject({ deductions: 0, deduction_reasons: [] });
    });
  });

  describe('responses', () => {
    it('returns the analysis body exactly as the backend produced it', async () => {
      const svc = await loadAiService(CONFIGURED_URL);
      const backendBody = { expected_salary: 4100, risk: 'underpaid', diff_percent: -14.6 };
      callServerFunctionMock.mockResolvedValue(backendBody);

      const result = await svc.analyzeSalary(3500, 480, 250);

      expect(result).toEqual(backendBody);
      expect(result).toBe(backendBody);
    });

    it('passes an empty ranking through without substituting a placeholder', async () => {
      const svc = await loadAiService(CONFIGURED_URL);
      callServerFunctionMock.mockResolvedValue({ employees: [], best_employee: null });

      const result = await svc.bestEmployees([], 5);

      expect(result).toEqual({ employees: [], best_employee: null });
      expect(result.best_employee).toBeNull();
    });

    it('returns null unchanged — the response is never validated against its declared type', async () => {
      const svc = await loadAiService(CONFIGURED_URL);
      callServerFunctionMock.mockResolvedValue(null);

      await expect(svc.predictOrders(history)).resolves.toBeNull();
    });
  });

  describe('error propagation', () => {
    it.each(endpoints)('$method rethrows the original server error instance', async ({ method, call }) => {
      const svc = await loadAiService(CONFIGURED_URL);
      const failure = new Error('ai backend unreachable');
      callServerFunctionMock.mockRejectedValue(failure);

      await expect(call(svc)).rejects.toBe(failure);
      expect(consoleErrorSpy).toHaveBeenCalledWith(`[AIService] ${method} failed:`, failure);
    });

    it('does not swallow a non-Error rejection', async () => {
      const svc = await loadAiService(CONFIGURED_URL);
      callServerFunctionMock.mockRejectedValue('Not authenticated: no access token available');

      await expect(svc.smartAlerts(history)).rejects.toBe('Not authenticated: no access token available');
    });
  });
});
