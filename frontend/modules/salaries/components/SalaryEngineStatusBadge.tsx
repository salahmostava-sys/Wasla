import { useTl } from '@app/i18n/literals';
type SalaryEngineStatusBadgeProps = Readonly<{
  loadingData: boolean;
  previewBackendError: string | null;
  /** Phase 2: table is visible, preview RPC still loading in background */
  isRefreshingPreview?: boolean;
}>;

/** حالة اتصال معاينة محرك الرواتب من الخادم. */
export function SalaryEngineStatusBadge({
  loadingData,
  previewBackendError,
  isRefreshingPreview = false,
}: Readonly<SalaryEngineStatusBadgeProps>) {
  const tl = useTl();
  // Phase 1: initial load — full spinner
  if (loadingData) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-muted-foreground/30 bg-muted/30 px-2 py-0.5 text-xs text-muted-foreground">
        <span className="h-2 w-2 rounded-full bg-muted-foreground/70 animate-pulse" />
        <span>{tl('جارٍ تحميل بيانات الرواتب')}</span>
      </span>
    );
  }

  // Phase 2: preview RPC loading in background
  if (isRefreshingPreview) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-xs text-foreground ">
        <span className="h-2 w-2 rounded-full bg-warning animate-pulse" />
        <span>{tl('جارٍ تحديث أرقام التفصيل…')}</span>
      </span>
    );
  }

  // Error state
  if (previewBackendError) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-xs text-destructive">
        <span className="h-2 w-2 rounded-full bg-destructive" />
        <span>{tl('المحرك غير متاح')}</span>
      </span>
    );
  }

  // All good
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-success/40 bg-success/10 px-2 py-0.5 text-xs text-success">
      <span className="h-2 w-2 rounded-full bg-success" />
      <span>{tl('المحرك متصل')}</span>
    </span>
  );
}
