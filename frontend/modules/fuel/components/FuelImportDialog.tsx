import { useRef, useState } from 'react';
import { UploadCloud, Download, TriangleAlert, CheckCircle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { Button } from '@shared/components/ui/button';
import { NameMappingDialog } from '@modules/orders/components/NameMappingDialog';
import type { UnmatchedEmployeeName } from '@shared/lib/nameMatching';
import type { Employee, DailyRow } from '@modules/fuel/types/fuel.types';
import { getErrorMessage } from '@services/serviceError';
import { logError } from '@shared/lib/logger';
import {
  clearImportFailure,
  readImportFailure,
  recordImportFailure,
} from '@modules/fuel/lib/lastImportError';
import {
  buildDailyLookup,
  buildFuelImportRows,
  downloadFuelMetricTemplate,
  parseFuelImportFile,
  runFuelImportUpload,
  type FuelImportRowPayload,
  type FuelMetric,
  type FuelPlateDayError,
  type PlateResolvedCell,
  type VehicleAssignmentHistoryRow,
} from '@modules/fuel/lib/fuelSpreadsheetImport';

type Props = Readonly<{
  open: boolean;
  onOpenChange: (v: boolean) => void;
  metric: FuelMetric;
  dayArr: number[];
  year: number;
  month: number;
  employees: Employee[];
  templateEmployees: Employee[];
  /** Rows behind the template's pre-filled values — the filtered, on-screen set. */
  dailyRows: DailyRow[];
  /**
   * Every row in the month, unfiltered. A single-metric import writes the *other*
   * metric back unchanged, so this lookup must see rows the page's employee/platform
   * filters hide — otherwise importing km would zero their fuel cost. Falls back to
   * `dailyRows` when omitted.
   */
  monthDailyRows?: DailyRow[];
  /** Every vehicle_assignments row overlapping this month, for per-day plate resolution. */
  assignmentHistory: VehicleAssignmentHistoryRow[];
  bulkUpsertDailyMileage: (rows: FuelImportRowPayload[], chunkSize?: number) => Promise<{ saved: number; failed: { row: FuelImportRowPayload; error: string }[] }>;
  onImported: () => void;
}>;

const METRIC_LABEL: Record<FuelMetric, string> = { km: 'الكيلومترات', fuel: 'البنزين' };

/** "1، 2، 3، 4، 5" → "1-5", so a plate failing all 31 days reads as one range instead of 31 numbers. */
function summarizeDays(days: number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  const parts: string[] = [];
  let rangeStart = sorted[0];
  for (let i = 0; i < sorted.length; i++) {
    const isLast = i === sorted.length - 1;
    if (isLast || sorted[i + 1] !== sorted[i] + 1) {
      parts.push(rangeStart === sorted[i] ? `${rangeStart}` : `${rangeStart}-${sorted[i]}`);
      if (!isLast) rangeStart = sorted[i + 1];
    }
  }
  return parts.join('، ');
}

const formatCoverage = (coverage: NonNullable<FuelPlateDayError['coverage']>): string =>
  coverage.map(({ start, end }) => `${start} ← ${end ?? 'حتى الآن'}`).join('، ');

/**
 * One line per plate instead of one per plate/day — a fleet export covering 49 plates ×
 * 31 days produced ~1500 near-identical lines, which buried the actual cause. Each line
 * also names *why* it failed, since an unrecognised plate number and a plate whose
 * handover period misses those days need completely different fixes.
 */
function buildPlateIssueMessages(plateDayErrors: FuelPlateDayError[]): string[] {
  const grouped = new Map<string, { plate: string; reason: string; days: number[]; coverage: NonNullable<FuelPlateDayError['coverage']> }>();
  plateDayErrors.forEach(({ plate, day, reason = 'unassigned_on_date', coverage = [] }) => {
    const key = `${plate}::${reason}`;
    const existing = grouped.get(key);
    if (existing) existing.days.push(day);
    else grouped.set(key, { plate, reason, days: [day], coverage });
  });

  return [...grouped.values()].map(({ plate, reason, days, coverage }) => {
    const daysLabel = `${days.length} يوم (${summarizeDays(days)})`;
    if (reason === 'unknown_plate') {
      return `لوحة «${plate}» — غير موجودة في سجل تسليم المركبات لهذا الشهر، فلم تُستورد ${daysLabel}. تأكد أن رقم اللوحة مكتوب بنفس صيغته المسجّلة في صفحة المركبات (عربي أو إنجليزي).`;
    }
    return `لوحة «${plate}» — مسجّلة في تسليم المركبات لكن بدون مندوب في هذه الأيام، فلم تُستورد ${daysLabel}. فترات التسليم المسجّلة: ${formatCoverage(coverage)}.`;
  });
}

/** Rows/cells the parser could not use at all — shown to the user before continuing, so nothing is silently dropped. */
function buildIssueMessages(errors: string[], plateDayErrors: FuelPlateDayError[]): string[] {
  return [...buildPlateIssueMessages(plateDayErrors), ...errors];
}

/**
 * Days attributed to a plate's first known holder because they precede every recorded
 * handover. These *will* be imported, so they are surfaced for confirmation rather than
 * as errors — they decide who carries the fuel cost, which is not something to apply silently.
 */
function buildAssumedMessages(plateResolvedCells: PlateResolvedCell[]): string[] {
  const grouped = new Map<string, { plate: string; from: string; days: number[] }>();
  plateResolvedCells.forEach(({ plate, date, assumedFromStart }) => {
    if (!assumedFromStart) return;
    const key = `${plate}::${assumedFromStart}`;
    const day = Number(date.slice(8, 10));
    const existing = grouped.get(key);
    if (existing) existing.days.push(day);
    else grouped.set(key, { plate, from: assumedFromStart, days: [day] });
  });

  return [...grouped.values()].map(({ plate, from, days }) => (
    `لوحة «${plate}» — ${days.length} يوم (${summarizeDays(days)}) تسبق تاريخ الاستلام المسجّل (${from})، وحُسبت على أول مندوب مسجّل لهذه المركبة.`
  ));
}

/** Rows the parser resolved successfully — shown alongside the problem list so the admin can see the full picture before deciding to continue or cancel. */
function buildCorrectMessages(state: {
  matrixByName: Map<string, { day: number; value: number }[]>;
  matched: Map<string, { id: string; name: string; similarity: number }>;
  nameRows: Map<string, number>;
  plateResolvedCells: PlateResolvedCell[];
}): string[] {
  const rows: { row: number; message: string }[] = [];

  state.matched.forEach((info, importedName) => {
    const row = state.nameRows.get(importedName);
    if (row === undefined) return;
    const dayCount = state.matrixByName.get(importedName)?.length ?? 0;
    rows.push({ row, message: `صف ${row}: ${info.name} — سيتم استيراد ${dayCount} يوم` });
  });

  const plateRowCounts = new Map<number, { plate: string; count: number }>();
  state.plateResolvedCells.forEach((cell) => {
    const existing = plateRowCounts.get(cell.row);
    if (existing) existing.count += 1;
    else plateRowCounts.set(cell.row, { plate: cell.plate, count: 1 });
  });
  plateRowCounts.forEach(({ plate, count }, row) => {
    rows.push({ row, message: `صف ${row}: لوحة «${plate}» — سيتم استيراد ${count} يوم` });
  });

  return rows.sort((a, b) => a.row - b.row).map((r) => r.message);
}

export function FuelImportDialog({
  open,
  onOpenChange,
  metric,
  dayArr,
  year,
  month,
  employees,
  templateEmployees,
  dailyRows,
  monthDailyRows,
  assignmentHistory,
  bulkUpsertDailyMileage,
  onImported,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [pendingUnmatched, setPendingUnmatched] = useState<UnmatchedEmployeeName[] | null>(null);
  const [pendingIssues, setPendingIssues] = useState<string[] | null>(null);
  const [pendingCorrect, setPendingCorrect] = useState<string[] | null>(null);
  const [pendingAssumed, setPendingAssumed] = useState<string[] | null>(null);
  /**
   * سبب فشل آخر محاولة رفع. يُبدأ من `sessionStorage` لا من null: لو أُعيد تحميل
   * الصفحة بعد الفشل مباشرة — وهو ما يحدث فعلاً عند المستخدم — فهذه هي النسخة
   * الوحيدة الباقية من الرسالة.
   */
  const [importError, setImportError] = useState<string | null>(
    () => readImportFailure()?.message ?? null,
  );
  const [pendingState, setPendingState] = useState<{
    matrixByName: Map<string, { day: number; value: number }[]>;
    matched: Map<string, { id: string; name: string; similarity: number }>;
    plateResolvedCells: PlateResolvedCell[];
    unmatched: UnmatchedEmployeeName[];
    nameRows: Map<string, number>;
  } | null>(null);

  const resetState = () => {
    setPendingUnmatched(null);
    setPendingIssues(null);
    setPendingCorrect(null);
    setPendingAssumed(null);
    setPendingState(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  /** Runs after issues (if any) are acknowledged: resolves unmatched names next, or finalizes straight away. */
  const proceedAfterIssues = async (state: NonNullable<typeof pendingState>) => {
    if (state.unmatched.length > 0) {
      setPendingUnmatched(state.unmatched);
      setPendingState(state);
      return;
    }
    const finalMapping = new Map<string, string>();
    state.matched.forEach((m, name) => finalMapping.set(name, m.id));
    await finalizeImport(finalMapping, state);
  };

  const finalizeImport = async (
    nameMapping: Map<string, string>,
    state: NonNullable<typeof pendingState>,
  ) => {
    setBusy(true);
    try {
      const dailyLookup = buildDailyLookup(monthDailyRows ?? dailyRows);
      const rows = buildFuelImportRows({
        matrixByName: state.matrixByName,
        nameMapping,
        plateResolvedCells: state.plateResolvedCells,
        metric,
        year,
        month,
        dailyLookup,
      });
      const result = await runFuelImportUpload({ rows, bulkUpsertDailyMileage });

      // لم يُحفظ أي سطر: تُترك النافذة مفتوحة والسبب مكتوباً فيها. إغلاقها مع
      // إعادة جلب البيانات هنا كان يجعل الفشل يبدو نجاحاً — تُحدَّث الشاشة،
      // وتومض رسالة الخطأ وتختفي قبل أن تُقرأ.
      if (result.saved === 0 && result.errorMessage) {
        setImportError(result.errorMessage);
        recordImportFailure(metric, result.errorMessage);
        return;
      }

      clearImportFailure();
      onImported();
      onOpenChange(false);
    } catch (err) {
      // أي فشل غير متوقع يُحفظ أيضاً قبل أن تُفرغ الصفحة، وإلا اختفى مع أي
      // إعادة تحميل ولم يبق للمستخدم سوى «حصل شيء ولم ألحق أقرأه».
      const message = getErrorMessage(err);
      logError('[Fuel] import failed unexpectedly', err);
      setImportError(message);
      recordImportFailure(metric, message);
    } finally {
      setBusy(false);
      resetState();
    }
  };

  const handleFileSelected = async (file: File) => {
    setBusy(true);
    setImportError(null);
    clearImportFailure();
    // Tracks locally whether this run left something pending (issues to review,
    // or names to map), so the `finally` block below doesn't wipe out state
    // that was just set — `pendingIssues`/`pendingUnmatched` in this closure
    // still hold their value from before this render, since setState doesn't
    // apply until the next render.
    let leftPending = false;
    try {
      const parsed = await parseFuelImportFile({ file, dayArr, year, month, employees, assignmentHistory });
      if (!parsed) return;

      const state = {
        matrixByName: parsed.matrixByName,
        matched: parsed.matched,
        plateResolvedCells: parsed.plateResolvedCells,
        unmatched: parsed.unmatched,
        nameRows: parsed.nameRows,
      };
      const issues = buildIssueMessages(parsed.errors, parsed.plateDayErrors);
      const assumed = buildAssumedMessages(parsed.plateResolvedCells);
      // Inferred attributions pause for review even with no errors: they will be imported
      // and they decide who carries the cost, so they must never apply unseen.
      if (issues.length > 0 || assumed.length > 0) {
        setPendingIssues(issues);
        setPendingAssumed(assumed);
        setPendingCorrect(buildCorrectMessages(state));
        setPendingState(state);
        leftPending = true;
        return;
      }
      if (state.unmatched.length > 0) leftPending = true;
      await proceedAfterIssues(state);
    } finally {
      setBusy(false);
      if (!leftPending) resetState();
    }
  };

  // `pendingIssues` may be an empty array when the only thing to review is an inferred
  // attribution, so the review dialog's wording keys off whether anything is actually blocked.
  const hasBlockingIssues = (pendingIssues?.length ?? 0) > 0;

  return (
    <>
      <Dialog
        open={open && !pendingUnmatched && !pendingIssues}
        onOpenChange={(v) => { if (!v) { resetState(); } onOpenChange(v); }}
      >
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle>رفع ملف {METRIC_LABEL[metric]} لكل المناديب</DialogTitle>
            <DialogDescription>
              القالب يحتوي على أسماء المناديب ورقم لوحة كل واحد، ثم عمود لكل يوم في الشهر.
              يكفي أن يحتوي الصف على <span className="font-medium text-foreground">رقم اللوحة أو اسم المندوب</span> —
              ولو كان فيه الاتنين، تُستخدم اللوحة أولاً (فيقرأ النظام مين كان معيَّناً عليها في كل يوم
              بالتحديد، حتى لو تغيّر المندوب خلال الشهر)، ويُستخدم الاسم لأي يوم تتعذّر فيه اللوحة.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3 py-2">
            <Button
              variant="outline"
              className="gap-2 justify-start"
              onClick={() => downloadFuelMetricTemplate(dayArr, metric, templateEmployees, dailyRows)}
            >
              <Download size={16} /> تحميل القالب
            </Button>
            <Button
              className="gap-2 justify-start"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              <UploadCloud size={16} /> {busy ? 'جاري المعالجة...' : 'اختيار ملف ورفعه'}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
              className="hidden"
              onClick={(e) => {
                (e.target as HTMLInputElement).value = '';
              }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileSelected(file);
              }}
            />
          </div>

          {importError && (
            <div className="flex flex-col gap-1.5 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
              <p className="flex items-center gap-2 text-sm font-medium text-destructive">
                <TriangleAlert size={16} /> لم يُحفظ أي سطر
              </p>
              <p className="text-xs text-foreground break-words">{importError}</p>
              <p className="text-xs text-muted-foreground">
                صحّح السبب أعلاه ثم أعد اختيار الملف. لم يتغيّر أي شيء في البيانات.
              </p>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>إغلاق</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!pendingIssues} onOpenChange={(v) => { if (!v) resetState(); }}>
        <DialogContent className="sm:max-w-xl" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-warning">
              <TriangleAlert size={18} /> {hasBlockingIssues ? 'بعض الأسطر بها مشكلة' : 'مراجعة قبل الاستيراد'}
            </DialogTitle>
            <DialogDescription>
              {hasBlockingIssues
                ? 'الأسطر التالية لن تُستورد. راجعها ثم اختر الاستمرار لاستيراد باقي الملف صحيحاً، أو الإلغاء لتصحيح الملف وإعادة رفعه.'
                : 'كل الأسطر ستُستورد، لكن بعض الأيام حُسبت بالاستنتاج. راجعها ثم اختر الاستمرار.'}
            </DialogDescription>
          </DialogHeader>

          {hasBlockingIssues && (
            <ul className="max-h-40 overflow-y-auto space-y-1.5 rounded-lg border border-border bg-muted/40 p-3 text-sm">
              {pendingIssues?.map((issue) => (
                <li key={issue} className="text-foreground">{issue}</li>
              ))}
            </ul>
          )}

          {pendingAssumed && pendingAssumed.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <p className="flex items-center gap-2 text-sm font-medium text-warning">
                <TriangleAlert size={16} /> أيام قبل تاريخ الاستلام المسجّل — ستُستورد بالاستنتاج ({pendingAssumed.length})
              </p>
              <ul className="max-h-40 overflow-y-auto space-y-1.5 rounded-lg border border-warning/40 bg-warning/5 p-3 text-sm">
                {pendingAssumed.map((line) => (
                  <li key={line} className="text-foreground">{line}</li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                لو المندوب المسؤول فعلاً كان مختلفاً في هذه الأيام، صحّح تاريخ الاستلام من صفحة سجل تسليم المركبات ثم أعد الرفع.
              </p>
            </div>
          )}

          {pendingCorrect && pendingCorrect.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <p className="flex items-center gap-2 text-sm font-medium text-success">
                <CheckCircle size={16} /> الأسطر الصحيحة ({pendingCorrect.length})
              </p>
              <ul className="max-h-40 overflow-y-auto space-y-1.5 rounded-lg border border-border bg-muted/40 p-3 text-sm">
                {pendingCorrect.map((line) => (
                  <li key={line} className="text-foreground">{line}</li>
                ))}
              </ul>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={resetState}>إلغاء</Button>
            <Button
              onClick={() => {
                if (!pendingState) return;
                const state = pendingState;
                setPendingIssues(null);
                proceedAfterIssues(state).catch(() => {});
              }}
            >
              {hasBlockingIssues ? 'الاستمرار واستيراد باقي الملف' : 'الاستمرار والاستيراد'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <NameMappingDialog
        open={!!pendingUnmatched}
        unmatched={pendingUnmatched ?? []}
        onConfirm={(mapping) => {
          if (!pendingState) return;
          const finalMapping = new Map<string, string>();
          pendingState.matched.forEach((m, name) => finalMapping.set(name, m.id));
          mapping.forEach((id, name) => finalMapping.set(name, id));
          finalizeImport(finalMapping, pendingState);
        }}
        onCancel={() => resetState()}
      />
    </>
  );
}
