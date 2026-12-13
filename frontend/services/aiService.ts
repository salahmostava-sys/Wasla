import { callServerFunction } from '@services/serverFunction';
import { logError } from '@shared/lib/logger';

/**
 * AI Service — Salary analysis endpoint proxied via `/api/ai-analytics`.
 * Types and endpoints mirror ai-backend/main.py (FastAPI).
 */
export interface SalaryAnalysisResponse {
  expected_salary: number;
  risk: 'underpaid' | 'normal' | 'overpaid';
  diff_percent: number;
}

class AIService {
  private readonly isConfiguredValue: boolean;

  constructor() {
    this.isConfiguredValue = this.checkConfiguration();
  }

  private checkConfiguration(): boolean {
    const aiBackendUrl = import.meta.env.VITE_AI_BACKEND_URL;
    return Boolean(aiBackendUrl && aiBackendUrl !== 'none');
  }

  isConfigured(): boolean {
    return this.isConfiguredValue;
  }

  private async post<T>(path: string, body: unknown): Promise<T> {
    if (!this.isConfiguredValue) throw new Error('AI backend is not configured');
    return callServerFunction<T>('ai-analytics', { path, payload: body });
  }

  async analyzeSalary(
    baseSalary: number,
    totalOrders: number,
    totalBonus: number
  ): Promise<SalaryAnalysisResponse> {
    try {
      return await this.post<SalaryAnalysisResponse>('/analyze', {
        base_salary: baseSalary,
        orders: totalOrders,
        bonus: totalBonus,
      });
    } catch (error) {
      logError('[AIService] analyzeSalary failed', error);
      throw error;
    }
  }
}

export const aiService = new AIService();
