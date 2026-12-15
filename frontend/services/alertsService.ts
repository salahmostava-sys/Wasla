import i18n from "@app/i18n";
import { supabase } from "./supabase/client";
import { throwIfError } from "./serviceError";

type QueryError = { message?: string } | null;

export interface AlertsSummary {
  unresolvedCount: number;
  urgentCount: number;
}

export type AlertWorkflowStatus = "open" | "in_progress" | "snoozed" | "resolved";

export type AlertWorkflowTarget = {
  persistedId?: string;
  sourceKey?: string;
  type: string;
  entityId?: string | null;
  entityType?: string | null;
  message: string;
  dueDate: string;
};

export type AlertWorkflowUpdate = {
  status: AlertWorkflowStatus;
  assignedTo: string | null;
  estimatedCost: number | null;
  resolutionNote: string | null;
  dueDate: string;
  actorId: string | null;
};

export type AssignableAlertUser = {
  id: string;
  name: string | null;
  email: string | null;
};

type AlertsFetchResult = [
  { data: unknown[] | null; error: QueryError },
  { data: unknown[] | null; error: QueryError },
  { data: unknown[] | null; error: QueryError },
  { data: unknown[] | null; error: QueryError },
  { data: unknown[] | null; error: QueryError },
  { data: unknown[] | null; error: QueryError },
  { data: unknown[] | null; error: QueryError },
  { data: unknown[] | null; error: QueryError },
  { data: unknown[] | null; error: QueryError }, // leave_returns
];

type AlertsPageData = {
  employees?: unknown[];
  vehicles?: unknown[];
  platform_accounts?: unknown[];
  alerts?: unknown[];
  commercial_records?: unknown[];
  rental_vehicles?: unknown[];
  leave_returns?: unknown[];
};

export const alertsService = {
  fetchSummary: async (
    expiryHorizon: string,
    urgentHorizon: string,
  ): Promise<AlertsSummary> => {
    const { data, error } = await supabase.rpc("alerts_summary_rpc", {
      p_expiry_horizon: expiryHorizon,
      p_urgent_horizon: urgentHorizon,
    });
    throwIfError(error, "alertsService.fetchSummary");

    const summary = data as { unresolved_count?: unknown; urgent_count?: unknown } | null;
    return {
      unresolvedCount: Number(summary?.unresolved_count ?? 0),
      urgentCount: Number(summary?.urgent_count ?? 0),
    };
  },

  /**
   * @param expiryHorizon تاريخ ISO (yyyy-MM-dd): تنبيه لكل ما ينتهي قبل هذا التاريخ (حسب «أيام التنبيه» في الإعدادات)
   */
  fetchAlertsDataWithTimeout: async (
    expiryHorizon: string,
    timeoutMs: number
  ): Promise<AlertsFetchResult> => {
    const controller = new AbortController();
    const rpcCall = supabase.rpc("alerts_page_data_rpc", {
      p_expiry_horizon: expiryHorizon,
    });
    const fetchAll = typeof (rpcCall as { abortSignal?: unknown }).abortSignal === "function"
      ? (rpcCall as unknown as { abortSignal: (signal: AbortSignal) => typeof rpcCall }).abortSignal(controller.signal)
      : rpcCall;

    const timeoutError = () => new Error(i18n.t("alertsFetchTimeout"));

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    let response: Awaited<typeof fetchAll>;
    try {
      response = await Promise.race([
        fetchAll,
        new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => {
            controller.abort();
            reject(timeoutError());
          }, timeoutMs);
        }),
      ]);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }

    throwIfError(response.error, "alertsService.fetchAlertsDataWithTimeout");
    const data = (response.data ?? {}) as AlertsPageData;
    const success = (rows: unknown[] | undefined) => ({ data: rows ?? [], error: null });

    return [
      success(data.employees),
      success(data.vehicles),
      success(data.platform_accounts),
      success(data.alerts),
      success([]), // Disabled spare_parts query per user request.
      success([]), // Operationally excluded employees must not surface in alerts.
      success(data.commercial_records),
      success(data.rental_vehicles),
      success(data.leave_returns),
    ];
  },

  fetchAssignableUsers: async (): Promise<AssignableAlertUser[]> => {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, name, email")
      .eq("is_active", true)
      .order("name")
      .limit(200);
    throwIfError(error, "alertsService.fetchAssignableUsers");
    return data ?? [];
  },

  saveWorkflow: async (
    target: AlertWorkflowTarget,
    workflow: AlertWorkflowUpdate,
  ): Promise<{ id: string }> => {
    const isResolved = workflow.status === "resolved";
    const payload = {
      status: workflow.status,
      assigned_to: workflow.assignedTo,
      estimated_cost: workflow.estimatedCost,
      resolution_note: workflow.resolutionNote,
      due_date: target.dueDate,
      snoozed_until: workflow.status === "snoozed" ? workflow.dueDate : null,
      is_resolved: isResolved,
      resolved_by: isResolved ? workflow.actorId : null,
    };

    let data: { id: string } | null = null;

    if (target.persistedId) {
      const updateRes = await supabase
        .from("alerts")
        .update(payload)
        .eq("id", target.persistedId)
        .select("id")
        .maybeSingle();
      throwIfError(updateRes.error, "alertsService.saveWorkflow (update)");
      data = updateRes.data;
    }

    if (!data?.id) {
      const upsertRes = await supabase
        .from("alerts")
        .upsert(
          {
            ...payload,
            source_key: target.sourceKey,
            type: target.type,
            entity_id: target.entityId,
            entity_type: target.entityType,
            message: target.message,
          },
          { onConflict: "source_key" },
        )
        .select("id")
        .maybeSingle();
      throwIfError(upsertRes.error, "alertsService.saveWorkflow (upsert)");
      data = upsertRes.data;
    }

    if (!data?.id) throw new Error("alertsService.saveWorkflow: alert not found");
    return { id: data.id };
  },
};
