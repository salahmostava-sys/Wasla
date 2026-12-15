import { useTranslation } from 'react-i18next';
import { useRef, useState, type RefObject } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, TriangleAlert, UploadCloud } from 'lucide-react';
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
import { logError, runSafe } from '@shared/lib/logger';
import { getErrorMessage } from '@services/serviceError';
import { downloadAoaWorkbook, readExcelMatrix } from '@shared/lib/xlsx';
import { defaultQueryRetry } from '@shared/lib/query';
import { employeeService } from '@services/employeeService';
import { leaveService } from '@services/leaveService';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { leaveQueryKeys } from '@modules/leaves/lib/queryKeys';
import { NameMappingDialog } from '@modules/orders/components/NameMappingDialog';
import type { UnmatchedEmployeeName } from '@shared/lib/nameMatching';
import { matchEmployeeNames } from '@core/fuelImportCore.js';
import {
  buildOpeningBalanceTemplateRows,
  parseOpeningBalanceMatrix,
  type ParsedOpeningBalanceRow,
} from '@modules/leaves/lib/openingBalanceImport';

type Props = Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}>;

type MatchedName = { id: string; name: string; similarity: number };

type PendingImport = {
  rows: ParsedOpeningBalanceRow[];
  matched: Map<string, MatchedName>;
  unmatched: UnmatchedEmployeeName[];
};

export function OpeningBalanceImport({ open, onOpenChange, onImported }: Props) {
  const { t, i18n } = useTranslation();
  const uid = authQueryUserId(useAuthQueryGate().userId);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [issues, setIssues] = useState<string[] | null>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [unmatchedOpen, setUnmatchedOpen] = useState(false);

  const { data: employees = [] } = useQuery({
    queryKey: leaveQueryKeys.employeesForImport(uid),
    enabled: open,
    queryFn: () => employeeService.getActiveEmployees(),
    retry: defaultQueryRetry,
    staleTime: 300_000,
  });

  const reset = () => {
    setIssues(null);
    setPending(null);
    setUnmatchedOpen(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDownloadTemplate = async () => {
    try {
      await downloadAoaWorkbook(buildOpeningBalanceTemplateRows(employees, t), {
        sheetName: t('leaveOpeningBalances'),
        fileName: 'opening_leave_balances.xlsx',
      });
    } catch (error) {
      logError('[Leaves] template download failed', error);
      toast.error(t('leaveTemplateFailed'));
    }
  };

  const commit = async (rows: ParsedOpeningBalanceRow[], nameToId: Map<string, string>) => {
    const payload = rows
      .map((row) => ({ employee_id: nameToId.get(row.name), days: row.days }))
      .filter((row): row is { employee_id: string; days: number } => Boolean(row.employee_id));

    if (payload.length === 0) {
      toast.error(t('leaveNoMatchedEmployees'));
      return;
    }

    setBusy(true);
    try {
      await leaveService.insertOpeningBalances(payload);
      toast.success(t('leaveOpeningSaved'), {
        description: t('leaveEmployeeCount', { count: payload.length }),
      });
      onImported();
      onOpenChange(false);
      reset();
    } catch (error) {
      logError('[Leaves] opening balance import failed', error);
      // الفهرس الفريد في الدفتر يرفض أي موظف له رصيد افتتاحي مسبق، ورفضه يُسقط
      // الدفعة كاملة. الرسالة تُمرَّر كما هي بدل ابتلاعها لأنها تحدد سبب الرفض.
      toast.error(t('leaveOpeningFailed'), {
        description: getErrorMessage(error),
        duration: 10_000,
      });
    } finally {
      setBusy(false);
    }
  };

  const proceed = async (state: PendingImport) => {
    if (state.unmatched.length > 0) {
      setPending(state);
      setUnmatchedOpen(true);
      return;
    }
    const nameToId = new Map<string, string>();
    state.matched.forEach((match, name) => nameToId.set(name, match.id));
    await commit(state.rows, nameToId);
  };

  const handleFile = async (file: File) => {
    setBusy(true);
    let leftPending = false;
    try {
      let matrix: unknown[][];
      try {
        matrix = await readExcelMatrix(await file.arrayBuffer());
      } catch {
        toast.error(t('leaveInvalidFile'), { description: t('leaveExcelReadFailed') });
        return;
      }

      const parsed = parseOpeningBalanceMatrix(matrix, t);
      if (parsed.rows.length === 0) {
        toast.error(t('leaveNoValidData'), { description: parsed.errors[0] });
        return;
      }

      const { matched, unmatched } = matchEmployeeNames(
        parsed.rows.map((row) => row.name),
        employees,
      );

      const state: PendingImport = { rows: parsed.rows, matched, unmatched };

      // الأخطاء تُعرض قبل الحفظ لا بعده: المستخدم يقرر إن كان يكمل بالصفوف
      // السليمة أم يصحّح الملف ويعيد الرفع، بدل أن تُستورد بعض الصفوف بصمت.
      if (parsed.errors.length > 0) {
        setIssues(parsed.errors);
        setPending(state);
        leftPending = true;
        return;
      }

      if (unmatched.length > 0) leftPending = true;
      await proceed(state);
    } finally {
      setBusy(false);
      if (!leftPending) reset();
    }
  };

  function renderOpeningImportActions() {
    return (
      <DialogFooter className="gap-2">
        <Button variant="outline" onClick={reset}>
          {t('leaveCancel')}
        </Button>
        <Button
          disabled={busy}
          onClick={() => {
            if (!pending) return;
            const state = pending;
            setIssues(null);
            proceed(state).catch((error) =>
              logError('[Leaves] opening import handler failed', error),
            );
          }}
        >
          {t('leaveContinueImport')}
        </Button>
      </DialogFooter>
    );
  }

  function renderOpeningImportFooter() {
    return (
      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          {t('leaveClose')}
        </Button>
      </DialogFooter>
    );
  }

  function renderOpeningImportHeader() {
    return (
      <DialogHeader>
        <DialogTitle>{t('leaveImportOpening')}</DialogTitle>
        <DialogDescription>{t('leaveOpeningDescription')}</DialogDescription>
      </DialogHeader>
    );
  }

  function renderImportIssuesHeader() {
    return (
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-warning">
          <TriangleAlert size={18} /> {t('leaveImportIssues')}{' '}
        </DialogTitle>
        <DialogDescription>{t('leaveImportIssuesDescription')}</DialogDescription>
      </DialogHeader>
    );
  }

  return (
    <>
      <Dialog
        open={open && !issues && !unmatchedOpen}
        onOpenChange={(next) => {
          if (!next) reset();
          onOpenChange(next);
        }}
      >
        <DialogContent className="sm:max-w-md" dir={i18n.dir()}>
          {renderOpeningImportHeader()}

          <OpeningBalanceFilePicker
            employeeCount={employees.length}
            busy={busy}
            fileInputRef={fileInputRef}
            handleFile={handleFile}
            handleDownloadTemplate={handleDownloadTemplate}
          />

          {renderOpeningImportFooter()}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(issues)}
        onOpenChange={(next) => {
          if (!next) reset();
        }}
      >
        <DialogContent className="sm:max-w-xl" dir={i18n.dir()}>
          {renderImportIssuesHeader()}

          <ul className="max-h-56 overflow-y-auto space-y-1.5 rounded-lg border border-border bg-muted/40 p-3 text-sm">
            {issues?.map((issue) => (
              <li key={issue} className="text-foreground">
                {issue}
              </li>
            ))}
          </ul>

          <p className="text-xs text-muted-foreground">
            {t('leaveValidRowsCount', { count: pending?.rows.length ?? 0 })}
          </p>

          {renderOpeningImportActions()}
        </DialogContent>
      </Dialog>

      <NameMappingDialog
        open={unmatchedOpen}
        unmatched={pending?.unmatched ?? []}
        onConfirm={(mapping) => {
          if (!pending) return;
          const nameToId = new Map<string, string>();
          pending.matched.forEach((match, name) => nameToId.set(name, match.id));
          mapping.forEach((id, name) => nameToId.set(name, id));
          setUnmatchedOpen(false);
          commit(pending.rows, nameToId).catch((error) =>
            logError('[Leaves] opening import handler failed', error),
          );
        }}
        onCancel={reset}
      />
    </>
  );
}

function OpeningBalanceFilePicker({
  employeeCount,
  busy,
  fileInputRef,
  handleFile,
  handleDownloadTemplate,
}: Readonly<{
  employeeCount: number;
  busy: boolean;
  fileInputRef: RefObject<HTMLInputElement>;
  handleFile: (file: File) => Promise<void>;
  handleDownloadTemplate: () => Promise<void>;
}>) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-3 py-2">
      <Button variant="outline" className="gap-2 justify-start" onClick={handleDownloadTemplate}>
        <Download size={16} /> {t('leaveTemplateCount', { count: employeeCount })}
      </Button>
      <Button
        className="gap-2 justify-start"
        disabled={busy}
        onClick={() => fileInputRef.current?.click()}
      >
        <UploadCloud size={16} /> {busy ? t('leaveProcessing') : t('leaveUploadFile')}
      </Button>
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onClick={(e) => {
          (e.target as HTMLInputElement).value = '';
        }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) runSafe(handleFile(file), 'OpeningBalanceImport.handleFile');
        }}
      />
    </div>
  );
}
