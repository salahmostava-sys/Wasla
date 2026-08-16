import { useRef, useState } from 'react';
import { UploadCloud, TriangleAlert, CheckCircle, CopyCheck, RefreshCw } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@shared/components/ui/dialog';
import { Button } from '@shared/components/ui/button';
import { toast } from '@shared/components/ui/sonner';
import { readExcelMatrix } from '@shared/lib/xlsx';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import { violationService } from '@services/violationService';
import { advanceService } from '@services/advanceService';
import { fuelService } from '@services/fuelService';
import {
  buildViolationImportColumnMap,
  parseViolationImportMatrix,
  toIsoDate,
  toViolationReviewPayload,
  type ParsedViolationImport,
  type ViolationImportIssue,
} from '@modules/violations/lib/violationImport';

type Props = Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}>;

const ISSUE_LABEL: Record<ViolationImportIssue['reason'], string> = {
  missing_number: 'رقم المخالفة فارغ — وهو المفتاح المستخدم لمنع التكرار',
  missing_date: 'تاريخ المخالفة غير صالح أو فارغ',
  missing_amount: 'مبلغ المخالفة غير صالح أو صفر',
  no_identifier: 'الصف لا يحتوي على رقم لوحة ولا اسم مندوب',
  unresolved: 'تعذّر تحديد المندوب من رقم اللوحة في هذا التاريخ ولا من الاسم',
};

/** One line per (reason, row-count) so a report with hundreds of bad rows stays readable. */
function summarizeIssues(issues: ViolationImportIssue[]): string[] {
  const grouped = new Map<ViolationImportIssue['reason'], ViolationImportIssue[]>();
  issues.forEach((issue) => {
    grouped.set(issue.reason, [...(grouped.get(issue.reason) ?? []), issue]);
  });
  return [...grouped.entries()].map(([reason, list]) => {
    const sample = list.slice(0, 4).map((i) => i.plate || i.employeeName || `صف ${i.row}`).join('، ');
    const more = list.length > 4 ? ` و${list.length - 4} غيرها` : '';
    return `${ISSUE_LABEL[reason]} — ${list.length} صف (${sample}${more}).`;
  });
}

/**
 * The raw shapes these two queries return, named so the dialog does not have to
 * fall back to `any`. They are deliberately NOT the parser's own
 * VehicleAssignmentHistoryRow / ViolationImportEmployee: this is the un-flattened
 * form straight from the joined select, and runParse below is what maps one to
 * the other.
 */
type RawAssignmentHistoryRow = {
  employee_id: string;
  start_date: string;
  end_date: string | null;
  vehicles?: { plate_number?: string | null; plate_number_en?: string | null } | null;
};

type RawImportEmployee = { id: string; name: string };

export function ViolationImportDialog({ open, onOpenChange, onImported }: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [parsed, setParsed] = useState<ParsedViolationImport | null>(null);
  const [allowDuplicates, setAllowDuplicates] = useState(false);
  const [cachedData, setCachedData] = useState<{
    matrix: unknown[][];
    assignmentHistory: RawAssignmentHistoryRow[];
    employees: RawImportEmployee[];
    existingViolationNumbers: Set<string>;
  } | null>(null);

  const reset = () => {
    setParsed(null);
    setAllowDuplicates(false);
    setCachedData(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const runParse = (
    matrix: unknown[][],
    assignmentHistory: RawAssignmentHistoryRow[],
    employees: RawImportEmployee[],
    existingViolationNumbers: Set<string>,
    ignoreExistingCheck: boolean,
  ) => {
    return parseViolationImportMatrix({
      matrix,
      assignmentHistory: (assignmentHistory ?? []).map((a) => ({
        employee_id: a.employee_id,
        start_date: a.start_date,
        end_date: a.end_date,
        plate_number: a.vehicles?.plate_number ?? '',
        plate_number_en: a.vehicles?.plate_number_en ?? null,
      })),
      employees: (employees ?? []).map((e) => ({ id: e.id, name: e.name })),
      existingViolationNumbers: ignoreExistingCheck ? new Set<string>() : existingViolationNumbers,
    });
  };

  const handleFile = async (file: File) => {
    setBusy(true);
    try {
      const matrix = await readExcelMatrix(await file.arrayBuffer());

      const dateColumn = buildViolationImportColumnMap(matrix[0] ?? []).date;
      const dates = dateColumn === undefined
        ? []
        : matrix.slice(1)
          .map((line) => toIsoDate(line?.[dateColumn]))
          .filter((date): date is string => Boolean(date))
          .sort((a, b) => a.localeCompare(b));

      const [assignmentHistory, employees, existingViolationNumbers] = await Promise.all([
        fuelService.getVehicleAssignmentHistory(
          dates[0] ?? '2000-01-01',
          dates[dates.length - 1] ?? '2100-01-01',
        ),
        advanceService.getEmployeesForViolationImport(),
        violationService.getExistingViolationNumbers(),
      ]);

      setCachedData({
        matrix,
        assignmentHistory,
        employees,
        existingViolationNumbers,
      });

      const result = runParse(matrix, assignmentHistory, employees, existingViolationNumbers, false);

      if ('error' in result) {
        toast.error(
          result.error === 'empty_file' ? 'الملف فارغ' : 'أعمدة الملف غير مكتملة',
          {
            description: result.error === 'empty_file'
              ? 'الملف لا يحتوي على أي صف بيانات بعد صف العناوين'
              : 'الملف يجب أن يحتوي على رقم المخالفة والتاريخ والمبلغ، وعلى رقم اللوحة أو اسم المندوب',
          },
        );
        return;
      }
      setParsed(result);
    } catch (error) {
      logError('[Violations] import parse failed', error);
      toast.error('تعذّر قراءة الملف', { description: getErrorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const handleAllowDuplicatesToggle = (enabled: boolean) => {
    if (!cachedData) return;
    setAllowDuplicates(enabled);
    const result = runParse(
      cachedData.matrix,
      cachedData.assignmentHistory,
      cachedData.employees,
      cachedData.existingViolationNumbers,
      enabled,
    );
    if (!('error' in result)) {
      setParsed(result);
      if (enabled) {
        toast.message('تم تضمين جميع المخالفات', {
          description: 'تم تجهيز كافة المخالفات لإعادة الاستيراد إلى جدول المراجعة.',
        });
      }
    }
  };

  const confirmImport = async () => {
    if (!parsed || parsed.rows.length === 0) return;
    setBusy(true);
    try {
      const result = await violationService.bulkCreateViolationReviews(
        parsed.rows.map(toViolationReviewPayload),
      );

      if (result.inserted === 0) {
        // Every row was already in the queue. Announcing success here is what
        // made a completely skipped re-import look like a completed one.
        toast.error('لم تتم إضافة أي مخالفة', {
          description: `جميع المخالفات (${result.skipped}) مسجلة مسبقاً في جدول المراجعة أو محوّلة بالفعل.`,
        });
        return;
      }

      toast.success('تم الاستيراد للمراجعة', {
        description: result.skipped > 0
          ? `تمت إضافة ${result.inserted} من ${result.attempted} مخالفة. تم تجاهل ${result.skipped} مخالفة مسجلة مسبقاً.`
          : `تمت إضافة ${result.inserted} مخالفة في جدول المراجعة.`,
      });
      onImported();
      onOpenChange(false);
      reset();
    } catch (error) {
      logError('[Violations] import save failed', error);
      toast.error('فشل الاستيراد', { description: getErrorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const issueMessages = parsed ? summarizeIssues(parsed.issues) : [];

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => { if (!next) reset(); onOpenChange(next); }}
    >
      <DialogContent className="sm:max-w-xl" dir="rtl">
        <DialogHeader>
          <DialogTitle>استيراد ملف المخالفات</DialogTitle>
          <DialogDescription>
            ارفع ملف المخالفات كما تُصدّره الجهة المرورية. يتعرّف النظام على الأعمدة تلقائياً
            (رقم المخالفة، التاريخ، الوقت، المدينة، المبلغ، الوصف، رقم اللوحة، ماركة المركبة)، ويربط كل
            مخالفة بالمندوب الذي كان مستلماً لهذه المركبة في تاريخ المخالفة.
          </DialogDescription>
        </DialogHeader>

        {!parsed && (
          <div className="flex flex-col gap-3 py-2">
            <Button className="gap-2 justify-start" disabled={busy} onClick={() => fileInputRef.current?.click()}>
              <UploadCloud size={16} /> {busy ? 'جاري القراءة...' : 'اختيار ملف Excel'}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) handleFile(file);
              }}
            />
          </div>
        )}

        {parsed && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
              <p className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-300">
                <CheckCircle size={17} /> جاهزة للاستيراد: {parsed.rows.length.toLocaleString('en-US')} مخالفة
              </p>
              {allowDuplicates && (
                <span className="text-[11px] font-semibold text-emerald-600 bg-emerald-100 dark:bg-emerald-950 px-2 py-0.5 rounded">
                  إعادة استيراد مفعلة 🔄
                </span>
              )}
            </div>

            {parsed.duplicates.length > 0 && !allowDuplicates && (
              <div className="flex flex-col gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-2 text-sm font-bold text-amber-700 dark:text-amber-300">
                    <CopyCheck size={16} /> مستوردة من قبل: {parsed.duplicates.length.toLocaleString('en-US')} مخالفة
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleAllowDuplicatesToggle(true)}
                    className="h-7 px-2.5 text-xs font-bold text-amber-800 dark:text-amber-200 border-amber-500/50 hover:bg-amber-500/20 gap-1 shadow-xs"
                  >
                    <RefreshCw size={12} />
                    <span>السماح بإعادة الاستيراد</span>
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  تم رصد هذه الأرقام مسبقاً في النظام. إذا قمت بحذفها مسبقاً وتريد إعادتها إلى جدول المراجعة والاستعلام، اضغط على <b>السماح بإعادة الاستيراد</b>.
                </p>
              </div>
            )}

            {issueMessages.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <p className="flex items-center gap-2 text-sm font-medium text-warning">
                  <TriangleAlert size={16} /> صفوف لن تُستورد ({parsed.issues.length.toLocaleString('en-US')})
                </p>
                <ul className="max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-border bg-muted/40 p-3 text-sm">
                  {issueMessages.map((message) => (
                    <li key={message} className="text-foreground">{message}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => { reset(); onOpenChange(false); }}>إغلاق</Button>
          {parsed && (
            <Button onClick={confirmImport} disabled={busy || parsed.rows.length === 0} className="font-bold">
              {busy ? 'جاري الحفظ...' : `استيراد ${parsed.rows.length.toLocaleString('en-US')} مخالفة`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
