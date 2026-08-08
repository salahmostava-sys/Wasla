import { useRef, useState } from 'react';
import { UploadCloud, TriangleAlert, CheckCircle, CopyCheck } from 'lucide-react';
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
import { loadXlsx } from '@shared/lib/xlsx';
import { logError } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import { violationService } from '@services/violationService';
import { advanceService } from '@services/advanceService';
import { fuelService } from '@services/fuelService';
import {
  buildViolationImportColumnMap,
  parseViolationImportMatrix,
  toIsoDate,
  toViolationDeductionPayload,
  type ParsedViolationImport,
  type ViolationImportIssue,
} from '@modules/violations/lib/violationImport';

type Props = Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}>;

const ISSUE_LABEL: Record<ViolationImportIssue['reason'], string> = {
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

export function ViolationImportDialog({ open, onOpenChange, onImported }: Props) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [parsed, setParsed] = useState<ParsedViolationImport | null>(null);

  const reset = () => {
    setParsed(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFile = async (file: File) => {
    setBusy(true);
    try {
      const XLSX = await loadXlsx();
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });

      // Load only the handover records the file's own date span needs, plus the roster for
      // the name fallback. The date column is located by header, never by position, since
      // exports reorder columns.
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
        advanceService.getEmployees(),
        violationService.getExistingViolationNumbers(),
      ]);

      const result = parseViolationImportMatrix({
        matrix,
        assignmentHistory: (assignmentHistory ?? []).map((a) => ({
          employee_id: a.employee_id,
          start_date: a.start_date,
          end_date: a.end_date,
          plate_number: a.vehicles?.plate_number ?? '',
          plate_number_en: a.vehicles?.plate_number_en ?? null,
        })),
        employees: (employees ?? []).map((e) => ({ id: e.id, name: e.name })),
        existingViolationNumbers,
      });

      if ('error' in result) {
        toast.error(
          result.error === 'empty_file' ? 'الملف فارغ' : 'أعمدة الملف غير مكتملة',
          {
            description: result.error === 'empty_file'
              ? 'الملف لا يحتوي على أي صف بيانات بعد صف العناوين'
              : 'الملف يجب أن يحتوي على عمودَي التاريخ والمبلغ، وعلى رقم اللوحة أو اسم المندوب',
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

  const confirmImport = async () => {
    if (!parsed || parsed.rows.length === 0) return;
    setBusy(true);
    try {
      const { saved, failed } = await violationService.bulkCreateFineDeductions(
        parsed.rows.map(toViolationDeductionPayload),
      );
      if (failed > 0) {
        toast.warning('تم الاستيراد مع أخطاء', { description: `نجح: ${saved} | فشل: ${failed}`, duration: 8000 });
      } else {
        toast.success('تم الاستيراد بنجاح', { description: `تمت إضافة ${saved} مخالفة` });
      }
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
            (الرقم، التاريخ، الوقت، المدينة، المبلغ، الوصف، رقم اللوحة، ماركة المركبة)، ويربط كل
            مخالفة بالمندوب الذي كان مستلماً لهذه المركبة في تاريخ المخالفة. المخالفات المستوردة
            من قبل تُتجاهَل تلقائياً بحسب رقم المخالفة.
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
            <p className="flex items-center gap-2 text-sm font-medium text-success">
              <CheckCircle size={16} /> جاهزة للاستيراد: {parsed.rows.length.toLocaleString('en-US')} مخالفة
            </p>

            {parsed.duplicates.length > 0 && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <CopyCheck size={16} /> مستوردة من قبل وسيتم تجاهلها: {parsed.duplicates.length.toLocaleString('en-US')}
              </p>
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
            <Button onClick={confirmImport} disabled={busy || parsed.rows.length === 0}>
              {busy ? 'جاري الحفظ...' : `استيراد ${parsed.rows.length.toLocaleString('en-US')} مخالفة`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
