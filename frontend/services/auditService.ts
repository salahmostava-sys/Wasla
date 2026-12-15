import { supabase } from '@services/supabase/client';
import type { Json } from '@services/supabase/types';
import { authService } from '@services/authService';
import { isMissingRpcError } from '@services/missingRpc';
import { logError } from '@shared/lib/logger';

export type AdminActionLogPayload = {
  action: string;
  table_name?: string | null;
  record_id?: string | null;
  meta?: Record<string, unknown>;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function auditFields(payload: AdminActionLogPayload) {
  const safeRecordId = payload.record_id && UUID_PATTERN.test(payload.record_id) ? payload.record_id : null;
  const tableName = payload.table_name ?? 'system';
  const meta = (payload.meta ?? {}) as Json;
  return { safeRecordId, tableName, meta };
}

export const auditService = {
  logAdminAction: async (payload: AdminActionLogPayload) => {
    const { safeRecordId, tableName, meta } = auditFields(payload);
    const rpcRes = await supabase.rpc('log_client_audit_event' as never, {
      p_action: payload.action,
      p_table_name: tableName,
      p_record_id: safeRecordId,
      p_meta: meta,
    } as never);

    if (!rpcRes.error) return;
    if (!isMissingRpcError(rpcRes.error)) {
      logError('[auditService] logAdminAction failed (non-fatal)', rpcRes.error, { level: 'warn' });
      return;
    }

    // Fallback while migration 20261213180000 is not yet applied.
    const user = await authService.getCurrentUser();
    const userId = user?.id ?? null;
    const { error } = await supabase.from('audit_log').insert({
      user_id: userId,
      action: payload.action,
      table_name: tableName,
      record_id: safeRecordId,
      new_value: { meta } as Json,
    });
    // Audit logging is a secondary side-effect. Never throw here — an RLS
    // error or transient network failure must not block the user's primary
    // action (delete, save, etc.).
    if (error) {
      logError('[auditService] logAdminAction failed (non-fatal)', error, { level: 'warn' });
    }
  },
};
