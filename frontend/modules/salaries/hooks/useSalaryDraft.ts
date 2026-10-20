/**
 * useSalaryDraft — manages draft auto-save logic for the salaries page.
 *
 * Extracted from SalariesPage to reduce the component's responsibility.
 * Handles:
 *  - Building the draft map from dirty rows
 *  - Mirroring to sessionStorage for tab-scoped offline persistence
 *  - Debounced server sync via salaryDraftService (2s after change)
 *  - Skipping the first render (avoids writing back what we just loaded)
 *  - Resetting tracking refs when selectedMonth or user changes
 */
import { useEffect, useRef } from 'react';
import { logError } from '@shared/lib/logger';
import { toast } from '@shared/components/ui/sonner';
import { salaryDraftService } from '@services/salaryDraftService';
import { buildSalaryDraftPatch } from '@modules/salaries/lib/salaryDomain';
import type { SalaryRow } from '@modules/salaries/types/salary.types';
import { runSerializedOperation } from '@shared/lib/serializedOperations';
import { useTl } from '@app/i18n/literals';

const DRAFT_DEBOUNCE_MS = 2_000;

const buildSalaryDraftMap = (rows: SalaryRow[]) => {
  const draft: Record<string, ReturnType<typeof buildSalaryDraftPatch>> = {};
  rows
    .filter((row) => !!row.isDirty)
    .forEach((row) => {
      draft[row.id] = buildSalaryDraftPatch(row);
    });
  return draft;
};

interface UseSalaryDraftParams {
  rows: SalaryRow[];
  loadingData: boolean;
  selectedMonth: string;
  rowsMonth: string | null;
  salariesDraftKey: string;
  userId: string | undefined;
}

export function useSalaryDraft({
  rows,
  loadingData,
  selectedMonth,
  rowsMonth,
  salariesDraftKey,
  userId,
}: UseSalaryDraftParams): void {
  const tl = useTl();
  const skipNextDraftSaveRef = useRef(true);
  const lastDraftSignatureRef = useRef<string | null>(null);
  const draftOperationKey = `salaryDraft:${userId ?? 'anonymous'}:${selectedMonth}`;

  // Reset draft tracking when selectedMonth or user changes so the first render
  // with new data doesn't trigger a premature server sync.
  // FIX M2: userId was missing from deps — reset must run when user switches too
  useEffect(() => {
    skipNextDraftSaveRef.current = true;
    lastDraftSignatureRef.current = null;
  }, [selectedMonth, userId]);

  // Draft auto-save effect:
  // 1. Build draft patch from dirty rows → serialize to JSON.
  // 2. Mirror to sessionStorage for tab-scoped offline persistence.
  // 3. On first data load (skipNextDraftSaveRef), capture signature but don't sync to server.
  // 4. On subsequent changes, compare signature. If changed, debounce 2s then sync to server.
  useEffect(() => {
    if (loadingData || rowsMonth !== selectedMonth) return;

    const draft = buildSalaryDraftMap(rows);
    const serializedDraft = JSON.stringify(draft);

  // ── sessionStorage mirror (cleared when browser tab closes) ─────────────
    try {
      if (Object.keys(draft).length === 0) {
        sessionStorage.removeItem(salariesDraftKey);
      } else {
        sessionStorage.setItem(salariesDraftKey, serializedDraft);
      }
    } catch (e) {
      logError('[SalaryDraft] Failed to mirror drafts to sessionStorage', e, { level: 'warn' });
    }

    // ── Skip first render (data just loaded) ──────────────────────────────
    if (skipNextDraftSaveRef.current) {
      skipNextDraftSaveRef.current = false;
      lastDraftSignatureRef.current = serializedDraft;
      return;
    }

    // ── Skip if nothing changed ───────────────────────────────────────────
    if (lastDraftSignatureRef.current === serializedDraft) return;

    // FIX W1: if draft is now empty (e.g. after approve/pay cleared isDirty),
    // sync immediately — do not debounce. This ensures the server draft is
    // cleared even if a previous 2s timer was cancelled mid-flight by approve.
    const draftIsEmpty = Object.keys(draft).length === 0;
    if (draftIsEmpty) {
      lastDraftSignatureRef.current = serializedDraft;
      (async () => {
        try {
          await runSerializedOperation(
            draftOperationKey,
            () => salaryDraftService.syncDraftsForMonth(selectedMonth, draft),
          );
        } catch (e) {
          logError('[SalaryDraft] Failed to clear server drafts after approve', e, { level: 'warn' });
          toast.error(tl('فشل مسح المسودات من الخادم بعد الاعتماد'));
        }
      })().catch((e) => { logError('[SalaryDraft] Unexpected error clearing server drafts', e, { level: 'warn' }); });
      return;
    }

    // ── Debounced server sync (dirty rows) ────────────────────────────────
    const timer = setTimeout(() => {
      (async () => {
        try {
          await runSerializedOperation(
            draftOperationKey,
            () => salaryDraftService.syncDraftsForMonth(selectedMonth, draft),
          );
          lastDraftSignatureRef.current = serializedDraft;
        } catch (e) {
          logError('[SalaryDraft] Failed to auto-save drafts to server', e, { level: 'warn' });
          toast.error(tl('فشل حفظ المسودات تلقائياً — سيتم إعادة المحاولة'));
        }
      })().catch((e) => { logError('[SalaryDraft] Unexpected error during debounced sync', e, { level: 'warn' }); });
    }, DRAFT_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [rows, loadingData, rowsMonth, salariesDraftKey, selectedMonth, userId, draftOperationKey, tl]);
}
