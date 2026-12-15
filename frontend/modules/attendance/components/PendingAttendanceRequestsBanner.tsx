import { useState, useEffect, useCallback, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Camera,
  Clock,
  User,
  Check,
  X,
  Loader2,
  Image as ImageIcon,
  ExternalLink,
  Sparkles,
  RefreshCw,
  PenLine,
  AlertTriangle,
} from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Badge } from '@shared/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@shared/components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@shared/components/ui/sheet';
import { useToast } from '@shared/hooks/use-toast';
import { useLanguage } from '@app/providers/LanguageContext';
import {
  getTelegramRiderRequests,
  resolveTelegramRiderRequest,
  getTelegramRequestPhoto,
  type TelegramRiderRequestItem,
} from '@services/telegramService';
import { getErrorMessage } from '@services/serviceError';
import { ServerFunctionError } from '@services/serverFunction';
import { ARABIC_LOCALE } from '@shared/lib/formatters';
import { Skeleton } from '@shared/components/ui/skeleton';
import { TableStatusPanel } from '@shared/components/ui/table-status-panel';
import { tl } from '@app/i18n/literals';

interface Props {
  canEdit: boolean;
  onAttendanceChanged?: () => void;
}

interface RequestsSectionBodyProps {
  hasRequests: boolean;
  loading: boolean;
  loadError: string | null;
  onRetry: () => void;
  children: ReactNode;
}

function RequestsFeedback({ loading, loadError, onRetry }: Pick<RequestsSectionBodyProps, 'loading' | 'loadError' | 'onRetry'>) {
  const { t } = useTranslation();
  if (loading) {
    return (
      <div role="status" aria-label={t('attendanceRequestsLoading')} className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
        <Loader2 size={16} className="animate-spin text-primary" />
        <span>{t('attendanceRequestsLoading')}</span>
      </div>
    );
  }
  if (loadError) {
    return (
      <div role="alert" className="flex flex-col items-center gap-2 py-10 text-center">
        <p className="text-sm font-semibold text-foreground">{t('attendanceRequestsLoadFailed')}</p>
        <p className="text-xs text-muted-foreground">{loadError}</p>
        <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={onRetry}><RefreshCw size={14} />{t('retry')}</Button>
      </div>
    );
  }
  return <TableStatusPanel status="empty" title={t('attendanceRequestsEmpty')} description={tl('تصل هنا طلبات الحضور والانصراف وتصحيح الحضور التي يرسلها المناديب عبر بوت تيليجرام.')} />;
}

function RequestsSectionBody({ hasRequests, loading, loadError, onRetry, children }: RequestsSectionBodyProps) {
  if (!hasRequests) return <RequestsFeedback loading={loading} loadError={loadError} onRetry={onRetry} />;
  return <div className="space-y-3">{children}</div>;
}

export default function PendingAttendanceRequestsBanner({ canEdit, onAttendanceChanged }: Props) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const { isRTL, lang } = useLanguage();
  const [requests, setRequests] = useState<TelegramRiderRequestItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // The Telegram server checks explicit per-user permissions, so a user who can see
  // this page may still be refused (403). That is not an error to retry: hide the feature.
  const [forbidden, setForbidden] = useState(false);
  const forbiddenRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [approvingAll, setApprovingAll] = useState(false);

  // Photo preview modal state
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [activePhotoUrl, setActivePhotoUrl] = useState<string | null>(null);
  const [activeRiderName, setActiveRiderName] = useState<string>('');

  const fetchAttendanceRequests = useCallback(async () => {
    if (forbiddenRef.current) return;
    setLoading(true);
    setLoadError(null);
    try {
      const allPending = await getTelegramRiderRequests('pending');
      // Filter to attendance-related requests (check_in, check_out, attendance_correction)
      const attendanceOnly = allPending.filter((r) =>
        ['check_in', 'check_out', 'attendance_correction'].includes(r.request_type)
      );
      setRequests(attendanceOnly);
    } catch (err) {
      if (err instanceof ServerFunctionError && err.status === 403) {
        forbiddenRef.current = true;
        setForbidden(true);
        setRequests([]);
        return;
      }
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAttendanceRequests();

    // Refresh when the operator returns instead of issuing a request every
    // 30 seconds while the page is idle. The drawer retains manual refresh.
    const refreshOnFocus = () => { void fetchAttendanceRequests(); };
    window.addEventListener('focus', refreshOnFocus);
    return () => window.removeEventListener('focus', refreshOnFocus);
  }, [fetchAttendanceRequests]);

  const handleResolve = async (id: string, decision: 'approve' | 'reject') => {
    if (!canEdit) return;
    setResolvingId(id);
    try {
      await resolveTelegramRiderRequest(id, decision);
      toast({
        title: decision === 'approve' ? t('attendanceApproveSuccess') : t('attendanceRejectSuccess'),
        description: t('attendanceResolveSuccessDescription'),
      });
      fetchAttendanceRequests();
      onAttendanceChanged?.();
    } catch (err) {
      toast({
        title: t('attendanceResolveFailed'),
        description: getErrorMessage(err),
        variant: 'destructive',
      });
    } finally {
      setResolvingId(null);
    }
  };

  /**
   * Approves each pending request, then reports what actually happened.
   *
   * The previous version swallowed every individual failure and always announced
   * "all requests approved", so a run where every single approval failed looked
   * identical to a clean one — and the operator would move on believing the
   * attendance was recorded. Failures are counted and named instead, and a run
   * with no successes is reported as a failure, not a success.
   */
  const reportApprovals = (successCount: number, failures: { riderName: string; reason: string }[]) => {
    if (successCount === 0) {
      toast({
        title: t('attendanceApproveNone'),
        description: failures[0]?.reason ?? t('attendanceApproveNoneDescription'),
        variant: 'destructive',
      });
    } else if (failures.length > 0) {
      toast({
        title: t('attendanceApprovePartialTitle', { success: successCount, total: requests.length }),
        description: t('attendanceApprovePartialDescription', {
          count: failures.length,
          names: new Intl.ListFormat(lang === 'ar' ? ARABIC_LOCALE : 'en-US').format(
            failures.map((failure) => failure.riderName),
          ),
        }),
        variant: 'destructive',
      });
    } else {
      toast({
        title: t('attendanceApproveAllSuccess'),
        description: t('attendanceApproveAllDescription', { count: successCount }),
      });
    }
  };

  const handleApproveAll = async () => {
    if (!canEdit || requests.length === 0) return;
    setApprovingAll(true);
    const failures: { id: string; riderName: string; reason: string }[] = [];
    let successCount = 0;
    try {
      const BATCH_SIZE = 5;
      for (let i = 0; i < requests.length; i += BATCH_SIZE) {
        const batch = requests.slice(i, i + BATCH_SIZE);
        await Promise.all(batch.map(async (req) => {
          try {
            await resolveTelegramRiderRequest(req.id, 'approve');
            successCount += 1;
          } catch (err) {
            failures.push({
              id: req.id,
              riderName: req.employees?.name ?? t('attendanceRiderFallback'),
              reason: getErrorMessage(err),
            });
          }
        }));
      }

      reportApprovals(successCount, failures);

      fetchAttendanceRequests();
      onAttendanceChanged?.();
    } finally {
      setApprovingAll(false);
    }
  };

  // Identified by request id, not Telegram file id: the server authorizes the
  // request and returns the image itself, so no bot token reaches the browser.
  const photoRequestRef = useRef(0);
  const handleOpenPhoto = async (requestId: string, riderName: string) => {
    const photoRequest = ++photoRequestRef.current;
    const isCurrent = () => photoRequestRef.current === photoRequest;
    setActiveRiderName(riderName);
    setPhotoModalOpen(true);
    setPhotoLoading(true);
    setActivePhotoUrl(null);
    try {
      const res = await getTelegramRequestPhoto(requestId);
      if (!isCurrent()) return;
      if (res?.data_url) {
        setActivePhotoUrl(res.data_url);
      } else {
        toast({
          title: t('attendancePhotoUnavailableTitle'),
          description: t('attendancePhotoExpired'),
          variant: 'destructive',
        });
      }
    } catch (err) {
      if (!isCurrent()) return;
      toast({
        title: t('attendancePhotoLoadError'),
        description: getErrorMessage(err),
        variant: 'destructive',
      });
    } finally {
      if (isCurrent()) setPhotoLoading(false);
    }
  };

  if (forbidden) return null;

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen} hideCloseButton>
        <SheetTrigger asChild>
          <Button
            type="button"
            variant="outline"
            aria-label={t('attendanceRequestsAccessible', { count: requests.length })}
            aria-expanded={open}
            aria-haspopup="dialog"
            className="gap-2"
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : <Camera size={16} />}
            <span>{t('attendanceRequests')}</span>
            <Badge variant="secondary" className="min-w-6 justify-center px-1.5 text-xs">
              {requests.length}
            </Badge>
          </Button>
        </SheetTrigger>

        <SheetContent
          side={isRTL ? 'left' : 'right'}
          className="relative flex w-full flex-col p-0 sm:max-w-lg"
          dir={isRTL ? 'rtl' : 'ltr'}
        >
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={t('close')}
            onClick={() => setOpen(false)}
            className="absolute end-3 top-3 z-10 h-8 w-8 p-0 text-muted-foreground"
          >
            <X size={16} aria-hidden />
          </Button>
          <div className="border-b p-5 pb-4">
            <SheetHeader>
              <div className="flex items-center justify-between gap-3 pe-8">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Camera size={18} />
                  </span>
                  <SheetTitle className="text-start">{t('attendanceRequests')}</SheetTitle>
                </div>
                <Badge variant="outline" className="shrink-0 text-xs font-bold">
                  {t('attendanceRequestsPendingCount', { count: requests.length })}
                </Badge>
              </div>
              <SheetDescription className="text-start">
                {t('attendanceRequestsDescription')}
              </SheetDescription>
            </SheetHeader>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4 custom-scrollbar">
            <div className="mb-3 flex justify-end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={fetchAttendanceRequests}
                disabled={loading}
                className="gap-1.5 text-muted-foreground"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                {t('refresh')}
              </Button>
            </div>

            <RequestsSectionBody
              hasRequests={requests.length > 0}
              loading={loading}
              loadError={loadError}
              onRetry={fetchAttendanceRequests}
            >
              {requests.map((req) => {
                const isResolving = resolvingId === req.id;
                const riderName = req.employees?.name ?? t('attendanceUnspecifiedRider');
                const timeStr = req.created_at
                  ? new Date(req.created_at).toLocaleTimeString(lang === 'ar' ? ARABIC_LOCALE : 'en-US', { hour: '2-digit', minute: '2-digit' })
                  : '';
                const dateStr = req.requested_date || (req.created_at ? req.created_at.slice(0, 10) : '');

                return (
                  <div
                    key={req.id}
                    className="flex flex-col justify-between rounded-xl border border-border/70 bg-card p-3 shadow-xs hover:border-warning/40 transition-colors gap-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary font-bold text-xs">
                          <User size={15} />
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-foreground truncate" title={riderName}>
                            {riderName}
                          </h4>
                          <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-0.5">
                            <Clock size={11} />
                            <span>{timeStr}</span>
                            <span>•</span>
                            <span>{dateStr}</span>
                          </div>
                        </div>
                      </div>

                      {req.request_type === 'check_in' && (
                        <Badge className="bg-success/10 text-success text-xs shrink-0">
                          <span className="inline-block size-2 rounded-full bg-success me-1" aria-hidden="true" />{t('attendanceCheckIn')}
                        </Badge>
                      )}
                      {req.request_type === 'check_out' && (
                        <Badge className="bg-destructive/10 text-destructive text-xs shrink-0">
                          <span className="inline-block size-2 rounded-full bg-destructive me-1" aria-hidden="true" />{t('attendanceCheckOut')}
                        </Badge>
                      )}
                      {req.request_type === 'attendance_correction' && (
                        <Badge className="bg-info/10 text-info text-xs shrink-0">
                          <PenLine size={12} className="me-1 inline" aria-hidden="true" />{t('attendanceCorrection')}
                        </Badge>
                      )}
                    </div>

                    {req.description && (
                      <p className="text-xs text-muted-foreground bg-muted/30 p-1.5 px-2 rounded-md line-clamp-2">
                        {req.description}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40 mt-auto">
                      {req.telegram_photo_file_id ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={t('attendanceViewPhoto')}
                          onClick={() => handleOpenPhoto(req.id, riderName)}
                          className="h-7 px-2 text-xs font-semibold gap-1 text-foreground bg-warning/10 hover:bg-warning/20"
                        >
                          <ImageIcon size={12} />
                          <span>{t('attendanceViewPhoto')}</span>
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">{t('attendanceWithoutPhoto')}</span>
                      )}

                      {canEdit && (
                        <div className="flex items-center gap-1 ms-auto">
                          <Button
                            variant="default"
                            size="sm"
                            disabled={isResolving || approvingAll}
                            onClick={() => handleResolve(req.id, 'approve')}
                            className="h-7 px-2.5 bg-success hover:bg-success/90 text-success-foreground text-xs font-bold gap-1"
                          >
                            {isResolving ? <Loader2 size={11} className="animate-spin" /> : <Check size={12} />}
                            <span>{t('attendanceApproveAction')}</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={isResolving || approvingAll}
                            onClick={() => handleResolve(req.id, 'reject')}
                            className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                            aria-label={t('reject')}
                          >
                            <X size={13} />
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </RequestsSectionBody>
          </div>

          {canEdit && requests.length > 0 && (
            <div className="mt-auto border-t bg-background p-4">
              <Button
                type="button"
                onClick={handleApproveAll}
                disabled={approvingAll || loading}
                className="w-full gap-2 bg-success text-success-foreground hover:bg-success/90"
              >
                {approvingAll ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                {t('attendanceApproveAllCount', { count: requests.length })}
              </Button>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {/* Photo Preview Lightbox Dialog */}
      <Dialog open={photoModalOpen} onOpenChange={setPhotoModalOpen}>
        <DialogContent className="max-w-md p-4">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <Camera size={16} className="text-warning" />
              <span>{t('attendanceProofTitle', { name: activeRiderName })}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              {t('attendanceProofDescription')}
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-center min-h-[260px] max-h-[420px] rounded-xl overflow-hidden bg-muted/40 border border-border/60 relative">
            {photoLoading && (
              <div role="status" aria-busy="true" className="absolute inset-0">
                <span className="sr-only">{t('attendancePhotoLoading')}</span>
                <Skeleton className="h-full w-full rounded-none" />
              </div>
            )}

            {!photoLoading && activePhotoUrl && (
              <img
                src={activePhotoUrl}
                alt={t('attendancePhotoAlt', { name: activeRiderName })}
                className="w-full h-full object-contain rounded-lg"
              />
            )}

            {!photoLoading && !activePhotoUrl && (
              <div className="text-center p-4 text-xs text-muted-foreground">
                <AlertTriangle size={14} className="me-1 inline text-warning" aria-hidden="true" />{t('attendancePhotoUnavailable')}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-2">
            {activePhotoUrl && (
              <Button
                  variant="outline"
                  size="sm"
                  as="a"
                  href={activePhotoUrl}
                  download={`check-in-${activeRiderName || 'rider'}.jpg`}
                  className="h-8 text-xs gap-1"
                >
                  <ExternalLink size={12} />
                  <span>{t('attendanceOpenFullSize')}</span>
                </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPhotoModalOpen(false)}
              className="h-8 text-xs ms-auto"
            >
              {t('close')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
