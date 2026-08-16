import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import * as maintenanceService from '@services/maintenanceService';
import type { MaintenanceInvoice } from '@services/maintenanceService';
import { storageService } from '@services/storageService';
import { logError } from '@shared/lib/logger';
import { alertQueryKeys } from '@shared/lib/queryKeys/alerts';

export function useMaintenanceLogs() {
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  return useQuery({
    queryKey: ['maintenance_logs', uid],
    queryFn: () => maintenanceService.getMaintenanceLogs(),
    enabled,
    staleTime: 2 * 60 * 1000,
  });
}

export function useSpareParts() {
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  return useQuery({
    queryKey: ['spare_parts', uid],
    queryFn: () => maintenanceService.getSpareparts(),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

export function useMaintenanceInvoices() {
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  return useQuery({
    queryKey: ['maintenance_invoices', uid],
    queryFn: () => maintenanceService.getMaintenanceInvoices(),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * Deletes an invoice and reconciles the archive.
 *
 * The database transaction is the only thing that decides whether the invoice is gone,
 * so nothing is removed optimistically — the cache is edited after the RPC resolves.
 * Storage cleanup then runs on the returned path and is deliberately allowed to fail
 * without undoing any of it: an orphaned file is recoverable, a resurrected invoice is
 * the bug this fixes.
 */
export function useDeleteMaintenanceInvoice() {
  const qc = useQueryClient();
  const { userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const invalidateMaintenance = useInvalidateMaintenanceQueries();
  const invoicesKey = ['maintenance_invoices', uid];

  return useMutation({
    mutationFn: async (invoiceId: string) => {
      const attachmentUrl = await maintenanceService.deleteMaintenanceInvoice(invoiceId);

      if (attachmentUrl) {
        try {
          await storageService.removeFile('invoice-attachments', attachmentUrl);
        } catch (error) {
          // Reported, never rethrown. The row is already committed as deleted.
          logError('[maintenance] invoice attachment cleanup failed', error);
        }
      }

      return invoiceId;
    },
    onSuccess: (invoiceId) => {
      // Drop the row straight away so the archive updates without waiting for the
      // refetch, then let the server confirm the final state.
      qc.setQueryData<MaintenanceInvoice[]>(invoicesKey, (current) =>
        current?.filter((invoice) => invoice.id !== invoiceId),
      );
      // Spare parts and their alerts changed too — the invoice's parts went with it.
      invalidateMaintenance();
    },
  });
}

export function useInvalidateMaintenanceQueries() {
  const qc = useQueryClient();
  const { userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  return useCallback(() => {
    qc.invalidateQueries({ queryKey: ['maintenance_logs', uid] }).catch(() => {});
    qc.invalidateQueries({ queryKey: ['spare_parts', uid] }).catch(() => {});
    qc.invalidateQueries({ queryKey: ['maintenance_invoices', uid] }).catch(() => {});
    qc.invalidateQueries({ queryKey: alertQueryKeys.pageDataRoot(uid) }).catch(() => {});
    qc.invalidateQueries({ queryKey: alertQueryKeys.summaries(uid) }).catch(() => {});
  }, [qc, uid]);
}
