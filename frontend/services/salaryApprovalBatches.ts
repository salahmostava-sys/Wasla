import {
  MAX_SALARY_APPROVAL_BATCH_SIZE,
} from './salaryApprovalContract';
import type {
  SalaryApprovalRecord,
  SalaryApprovalResult,
} from './salaryService';

export type SalaryApprovalBatchProgress = {
  completed: number;
  total: number;
  batchIndex: number;
  totalBatches: number;
};

export type SalaryApprovalBatchResult = {
  approvedRecords: SalaryApprovalResult[];
  completed: number;
  total: number;
  totalBatches: number;
  failedBatchIndex: number | null;
  failedBatchSize: number;
  error: unknown | null;
};

export async function approveSalaryRecordsInBatches(
  records: SalaryApprovalRecord[],
  approveBatch: (batch: SalaryApprovalRecord[]) => Promise<SalaryApprovalResult[]>,
  onBatchComplete?: (progress: SalaryApprovalBatchProgress) => void,
): Promise<SalaryApprovalBatchResult> {
  const total = records.length;
  const totalBatches = Math.ceil(total / MAX_SALARY_APPROVAL_BATCH_SIZE);
  const approvedRecords: SalaryApprovalResult[] = [];

  for (let batchStart = 0, batchIndex = 0; batchStart < total; batchStart += MAX_SALARY_APPROVAL_BATCH_SIZE, batchIndex += 1) {
    const batch = records.slice(batchStart, batchStart + MAX_SALARY_APPROVAL_BATCH_SIZE);
    try {
      const approvedBatch = await approveBatch(batch);
      approvedRecords.push(...approvedBatch);
      onBatchComplete?.({
        completed: approvedRecords.length,
        total,
        batchIndex,
        totalBatches,
      });
    } catch (error) {
      return {
        approvedRecords,
        completed: approvedRecords.length,
        total,
        totalBatches,
        failedBatchIndex: batchIndex,
        failedBatchSize: batch.length,
        error,
      };
    }
  }

  return {
    approvedRecords,
    completed: approvedRecords.length,
    total,
    totalBatches,
    failedBatchIndex: null,
    failedBatchSize: 0,
    error: null,
  };
}
