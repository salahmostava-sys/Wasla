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
import { logError, runSafe } from '@shared/lib/logger';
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
import { tl, useTl } from '@app/i18n/literals';

type Props = Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}>;

const ISSUE_LABEL: Record<ViolationImportIssue['reason'], string> = {
  get missing_number() { return tl('رقم المخالفة فارغ — وهو المفتاح المستخدم لمنع التكرار'); },
  get missing_date() { return tl('تاريخ المخالفة غير صالح أو فارغ'); },
  get missing_amount() { return tl('مبلغ المخالفة غير صالح أو صفر'); },
  get no_identifier() { return tl('الصف لا يحتوي على رقم لوحة ولا اسم مندوب'); },
  get unresolved() { return tl('تعذّر تحديد المندوب من رقم اللوحة في هذا التاريخ ولا من الاسم'); },
};

/** One line per (reason, row-count) so a report with hundreds of bad rows stays readable. */
function summarizeIssues(issues: ViolationImportIssue[]): string[] {
  const grouped = new Map<ViolationImportIssue['reason'], ViolationImportIssue[]>();
  issues.forEach((issue) => {
    grouped.set(issue.reason, [...(grouped.get(issue.reason) ?? []), issue]);
  });
  return [...grouped.entries()].map(([reason, list]) => {
    const sample = list.slice(0, 4).map((i) => i.plate || i.employeeName || tl('صف {{row}}', { row: i.row })).join(tl('، '));
    const more = list.length > 4 ? tl(' و{{count}} غيرها', { count: list.length - 4 }) : '';
    return tl('{{label}} — {{count}} صف ({{sample}}{{more}}).', { label: ISSUE_LABEL[reason], count: list.length, sample, more });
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
  const tl = useTl();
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
          result.error === 'empty_file' ? tl('الملف فارغ') : tl('أعمدة الملف غير مكتملة'),
          {
            description: result.error === 'empty_file'
              ? tl('الملف لا يحتوي على أي صف بيانات بعد صف العناوين')
              : tl('الملف يجب أن يحتوي على رقم المخالفة والتاريخ والمبلغ، وعلى رقم اللوحة أو اسم المندوب'),
          },
        );
        return;
      }
      setParsed(result);
    } catch (error) {
      logError('[Violations] import parse failed', error);
      toast.error(tl('تعذّر قراءة الملف'), { description: getErrorMessage(error) });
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
        toast.message(tl('تم تضمين جميع المخالفات'), {
          description: tl('تم تجهيز كافة المخالفات لإعادة الاستيراد إلى جدول المراجعة.'),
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
        toast.error(tl('لم تتم إضافة أي مخالفة'), {
          description: tl('جميع المخالفات ({{skipped}}) مسجلة مسبقاً في جدول المراجعة أو محوّلة بالفعل.', { skipped: result.skipped }),
        });
        return;
      }

      toast.success(tl('تم الاستيراد للمراجعة'), {
        description: result.skipped > 0
          ? tl('تمت إضافة {{inserted}} من {{attempted}} مخالفة. تم تجاهل {{skipped}} مخالفة مسجلة مسبقاً.', { inserted: result.inserted, attempted: result.attempted, skipped: result.skipped })
          : tl('تمت إضافة {{inserted}} مخالفة في جدول المراجعة.', { inserted: result.inserted }),
      });
      onImported();
      onOpenChange(false);
      reset();
    } catch (error) {
      logError('[Violations] import save failed', error);
      toast.error(tl('فشل الاستيراد'), { description: getErrorMessage(error) });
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
          <DialogTitle>{tl('استيراد ملف المخالفات')}</DialogTitle>
          <DialogDescription>
            {tl('ارفع ملف المخالفات كما تُصدّره الجهة المرورية. يتعرّف النظام على الأعمدة تلقائياً (رقم المخالفة، التاريخ، الوقت، المدينة، المبلغ، الوصف، رقم اللوحة، ماركة المركبة)، ويربط كل مخالفة بالمندوب الذي كان مستلماً لهذه المركبة في تاريخ المخالفة.')}
          </DialogDescription>
        </DialogHeader>

        {!parsed && (
          <div className="flex flex-col gap-3 py-2">
            <Button className="gap-2 justify-start" disabled={busy} onClick={() => fileInputRef.current?.click()}>
              <UploadCloud size={16} /> {busy ? tl('جاري القراءة…') : tl('اختيار ملف Excel')}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) runSafe(handleFile(file), 'ViolationImportDialog.handleFile');
              }}
            />
          </div>
        )}

        {parsed && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-success/10 border border-success/30">
              <p className="flex items-center gap-2 text-sm font-bold text-success ">
                <CheckCircle size={17} />{' '}{tl('جاهزة للاستيراد: {{value}} مخالفة', { value: parsed.rows.length.toLocaleString('en-US') })}
              </p>
              {allowDuplicates && (
                <span className="text-xs font-semibold text-success bg-success/10 px-2 py-0.5 rounded">
                  {tl('إعادة استيراد مفعلة')}
                </span>
              )}
            </div>

            {parsed.duplicates.length > 0 && !allowDuplicates && (
              <div className="flex flex-col gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-2 text-sm font-bold text-foreground ">
                    <CopyCheck size={16} />{' '}{tl('مستوردة من قبل: {{value}} مخالفة', { value: parsed.duplicates.length.toLocaleString('en-US') })}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleAllowDuplicatesToggle(true)}
                    className="h-7 px-2.5 text-xs font-bold text-foreground border-warning/50 hover:bg-warning/20 gap-1 shadow-xs"
                  >
                    <RefreshCw size={12} />
                    <span>{tl('السماح بإعادة الاستيراد')}</span>
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {tl('تم رصد هذه الأرقام مسبقاً في النظام. إذا قمت بحذفها مسبقاً وتريد إعادتها إلى جدول المراجعة والاستعلام، اضغط على')}{' '}<b>{tl('السماح بإعادة الاستيراد')}</b>.
                </p>
              </div>
            )}

            {issueMessages.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <p className="flex items-center gap-2 text-sm font-medium text-warning">
                  <TriangleAlert size={16} />{' '}{tl('صفوف لن تُستورد ({{value}})', { value: parsed.issues.length.toLocaleString('en-US') })}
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
          <Button variant="outline" onClick={() => { reset(); onOpenChange(false); }}>{tl('إغلاق')}</Button>
          {parsed && (
            <Button onClick={confirmImport} disabled={busy || parsed.rows.length === 0} className="font-bold">
              {busy ? tl('جاري الحفظ…') : tl('استيراد {{value}} مخالفة', { value: parsed.rows.length.toLocaleString('en-US') })}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
