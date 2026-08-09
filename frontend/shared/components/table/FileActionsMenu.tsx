import type React from 'react';
import { useRef } from 'react';
import { Loader2, FolderOpen, Download, FileSpreadsheet, Upload, Printer } from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@shared/components/ui/dropdown-menu';
import { cn } from '@shared/lib/utils';
import { useToast } from '@shared/hooks/use-toast';
import { logError } from '@shared/lib/logger';

export type FileActionLabels = Readonly<{
  export: string;
  template: string;
  import: string;
  print: string;
}>;

export type FileActionsMenuProps = Readonly<{
  onExport?: () => void | Promise<void>;
  onDownloadTemplate?: () => void | Promise<void>;
  onPrint?: () => void | Promise<void>;
  onImportFile?: ((file: File) => void | Promise<void>) | (() => void | Promise<void>);
  importMaxBytes?: number;
  loading?: boolean;
  disabled?: boolean;
  hideImport?: boolean;
  className?: string;
  labels?: Partial<FileActionLabels>;
  ariaLabel?: string;
  invalidSizeMessage?: string;
  invalidFormatMessage?: string;
  logPrefix?: string;
  triggerText?: string;
  extraMenuItems?: React.ReactNode;
}>;

const DEFAULT_LABELS: FileActionLabels = {
  export: 'تصدير Excel',
  template: 'تحميل قالب الاستيراد',
  import: 'استيراد Excel',
  print: 'طباعة الجدول',
};

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;

export function FileActionsMenu({
  onExport,
  onDownloadTemplate,
  onPrint,
  onImportFile,
  importMaxBytes = DEFAULT_MAX_BYTES,
  loading = false,
  disabled = false,
  hideImport = false,
  className,
  labels: customLabels,
  ariaLabel = 'إجراءات الملفات والبيانات',
  invalidSizeMessage,
  invalidFormatMessage = 'صيغة الملف غير مدعومة — استخدم xlsx أو xls',
  logPrefix = '[FileActionsMenu]',
  triggerText = 'ملفات',
  extraMenuItems,
}: FileActionsMenuProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const busy = loading || disabled;

  const labels = {
    ...DEFAULT_LABELS,
    ...customLabels,
  };

  const handleImportPick = () => {
    if (busy || !onImportFile) return;
    if (onImportFile.length === 0) {
      run(onImportFile as () => void | Promise<void>);
    } else {
      fileRef.current?.click();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > importMaxBytes) {
      const maxMb = Math.round(importMaxBytes / (1024 * 1024));
      toast({
        title: 'حجم الملف كبير جداً',
        description: invalidSizeMessage ?? `الحد الأقصى المسموح به هو ${maxMb} ميجابايت.`,
        variant: 'destructive',
      });
      return;
    }

    if (!/\.(xlsx|xls|csv)$/iu.test(file.name)) {
      toast({ title: invalidFormatMessage, variant: 'destructive' });
      return;
    }

    if (!onImportFile) return;

    try {
      await onImportFile(file);
    } catch (err) {
      logError(`${logPrefix} onImportFile failed`, err);
      toast({
        title: 'خطأ في استيراد الملف',
        description: 'حدث خطأ أثناء معالجة الملف، يرجى المحاولة مرة أخرى.',
        variant: 'destructive',
      });
    }
  };

  const run = async (fn?: () => void | Promise<void>) => {
    if (busy || !fn) return;
    try {
      await fn();
    } catch (err) {
      logError(`${logPrefix} action failed`, err);
      toast({
        title: 'خطأ في تنفيذ الإجراء',
        description: 'تعذر إكمال العملية، يرجى إعادة المحاولة.',
        variant: 'destructive',
      });
    }
  };

  const showImportItem = !hideImport && Boolean(onImportFile);

  return (
    <div className={cn('relative inline-flex items-center gap-2', className)}>
      {onImportFile && (
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
          className="hidden"
          onChange={handleFileChange}
        />
      )}

      {loading && (
        <span className="flex items-center gap-2 text-sm text-primary font-medium px-1" aria-live="polite">
          <Loader2 className="animate-spin size-4 shrink-0" aria-hidden />
          جارٍ المعالجة...
        </span>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            className="gap-1.5 h-9"
            aria-label={ariaLabel}
          >
            <FolderOpen size={14} /> {triggerText}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {onExport && (
            <DropdownMenuItem onClick={() => { run(onExport); }} className="flex flex-row items-center gap-2 text-right justify-start cursor-pointer">
              <Download size={14} className="text-muted-foreground shrink-0" />
              <span>{labels.export}</span>
            </DropdownMenuItem>
          )}
          {onDownloadTemplate && (
            <DropdownMenuItem onClick={() => { run(onDownloadTemplate); }} className="flex flex-row items-center gap-2 text-right justify-start cursor-pointer">
              <FileSpreadsheet size={14} className="text-muted-foreground shrink-0" />
              <span>{labels.template}</span>
            </DropdownMenuItem>
          )}
          {showImportItem && (
            <DropdownMenuItem onClick={handleImportPick} className="flex flex-row items-center gap-2 text-right justify-start cursor-pointer">
              <Upload size={14} className="text-muted-foreground shrink-0" />
              <span>{labels.import}</span>
            </DropdownMenuItem>
          )}
          {extraMenuItems}
          {onPrint && (
            <>
              {(onExport || onDownloadTemplate || showImportItem || extraMenuItems) && <DropdownMenuSeparator />}
              <DropdownMenuItem onClick={() => { run(onPrint); }} className="flex flex-row items-center gap-2 text-right justify-start cursor-pointer">
                <Printer size={14} className="text-muted-foreground shrink-0" />
                <span>{labels.print}</span>
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
