import { employeeService } from '@services/employeeService';
import attendanceService from '@services/attendanceService';
import { orderService } from '@services/orderService';
import { appService } from '@services/appService';
import { fuelService } from '@services/fuelService';
import { salaryService } from '@services/salaryService';
import { advanceService } from '@services/advanceService';
import { externalDeductionService } from '@services/externalDeductionService';
import { performanceService } from '@services/performanceService';
import { monthStartEnd } from '@services/employeeActivityService';
import { logError } from '@shared/lib/logger';
import type { SalaryApprovalRecord } from '@services/salaryService';

async function loadOptionalMileage(monthStart: string, monthEnd: string) {
  try {
    return await fuelService.getMonthlyDailyMileage(monthStart, monthEnd);
  } catch (error) {
    logError('[salaryDataService.getMonthlyContext] optional source failed: vehicle_mileage_daily', error, {
      level: 'warn',
    });
    return [];
  }
}

export const salaryDataService = {
  calculateSalaryForEmployeeMonth(
    employeeId: string,
    monthYear: string,
    paymentMethod = 'cash',
    manualDeduction = 0,
    manualDeductionNote: string | null = null
  ) {
    return salaryService.calculateSalaryForEmployeeMonth(
      employeeId,
      monthYear,
      paymentMethod,
      manualDeduction,
      manualDeductionNote
    );
  },

  calculateSalaryForMonth(monthYear: string, paymentMethod = 'cash') {
    return salaryService.calculateSalaryForMonth({ monthYear, paymentMethod });
  },

  getSalaryPreviewForMonth(monthYear: string) {
    return salaryService.getSalaryPreviewForMonth(monthYear);
  },

  async getMonthlyContext(selectedMonth: string) {
    const { start: monthStart, end: monthEnd } = monthStartEnd(selectedMonth);
    // One wave: none of these sources depends on another. Every source except
    // mileage is required — any rejection rejects the whole context.
    const [
      employees,
      orders,
      appsWithSchemeRes,
      savedRecords,
      attendanceRows,
      extRes,
      fuelRes,
      allAdvances,
    ] = await Promise.all([
      employeeService.getActiveForSalaryContext(),
      orderService.getSalaryContextOrdersByMonth(selectedMonth),
      appService.getActiveWithSalarySchemes(),
      salaryService.getMonthRecordsForSalaryContext(selectedMonth),
      attendanceService.getAttendanceByMonth(selectedMonth),
      externalDeductionService.getApprovedByMonth(selectedMonth),
      loadOptionalMileage(monthStart, monthEnd),
      advanceService.getActiveAndPausedForSalaryContext(),
    ]);

    return {
      employees,
      extRes,
      orders,
      appsWithSchemeRes,
      attendanceRows,
      fuelRes,
      savedRecords,
      allAdvances,
    };
  },

  async upsertSalaryRecord(record: Record<string, unknown>) {
    await salaryService.upsertMany([record]);
  },

  async upsertSalaryRecords(records: Record<string, unknown>[]) {
    await salaryService.upsertMany(records);
  },

  async delete(id: string) {
    await salaryService.delete(id);
  },

  approveSalaryRecords(records: SalaryApprovalRecord[]) {
    return salaryService.approveSalaryRecords(records);
  },

  getApprovalSourceRecords(employeeIds: string[], monthYear: string) {
    return salaryService.getApprovalSourceRecords(employeeIds, monthYear);
  },

  getRecordVersion(employeeId: string, monthYear: string) {
    return salaryService.getRecordVersion(employeeId, monthYear);
  },

  unapproveSalaryRecord(employeeId: string, monthYear: string, expectedVersion: number) {
    return salaryService.unapproveSalaryRecord(employeeId, monthYear, expectedVersion);
  },

  markSalaryPaid(salaryId: string) {
    return salaryService.markSalaryPaid(salaryId);
  },

  captureMonthSnapshot(monthYear: string) {
    return performanceService.captureSalaryMonthSnapshot(monthYear);
  },

  getInstallmentsByIds(installmentIds: string[]) {
    return advanceService.getInstallmentsByIds(installmentIds);
  },

  getAdvanceInstallmentStatuses(advanceId: string) {
    return advanceService.getAdvanceInstallmentStatuses(advanceId);
  },

  getMonthInstallmentsForAdvances(selectedMonth: string, advanceIds: string[]) {
    return advanceService.getMonthInstallmentsForAdvances(selectedMonth, advanceIds);
  },

  getPendingInstallmentsForAdvances(advanceIds: string[]) {
    return advanceService.getPendingInstallmentsForAdvances(advanceIds);
  },
};


