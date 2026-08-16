import { useState, useEffect, useCallback, type ReactNode } from 'react';
import {
  Camera,
  Clock,
  User,
  Check,
  X,
  Loader2,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  ExternalLink,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Badge } from '@shared/components/ui/badge';
import { Card, CardContent } from '@shared/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@shared/components/ui/dialog';
import { useToast } from '@shared/hooks/use-toast';
import {
  getTelegramRiderRequests,
  resolveTelegramRiderRequest,
  getTelegramRequestPhoto,
  type TelegramRiderRequestItem,
} from '@services/telegramService';
import { getErrorMessage } from '@services/serviceError';

interface Props {
  canEdit: boolean;
  onAttendanceChanged?: () => void;
}

interface RequestsToggleProps {
  hasRequests: boolean;
  expanded: boolean;
  loading: boolean;
  onToggle: () => void;
  onRefresh: () => void;
}

function RequestsToggle({ hasRequests, expanded, loading, onToggle, onRefresh }: RequestsToggleProps) {
  if (!hasRequests) {
    return (
      <Button variant="ghost" size="sm" onClick={onRefresh} disabled={loading} aria-label="تحديث طلبات الحضور والانصراف" className="h-8 px-2 text-muted-foreground hover:text-foreground">
        <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
      </Button>
    );
  }

  return (
    <Button variant="ghost" size="sm" onClick={onToggle} aria-label={expanded ? 'طي طلبات الحضور والانصراف' : 'عرض طلبات الحضور والانصراف'} className="h-8 px-2 text-muted-foreground hover:text-foreground">
      {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
    </Button>
  );
}

interface RequestsSectionBodyProps {
  hasRequests: boolean;
  expanded: boolean;
  loading: boolean;
  loadError: string | null;
  onRetry: () => void;
  children: ReactNode;
}

function RequestsFeedback({ loading, loadError, onRetry }: Pick<RequestsSectionBodyProps, 'loading' | 'loadError' | 'onRetry'>) {
  if (loading) {
    return (
      <CardContent role="status" aria-label="جارٍ تحميل طلبات الحضور والانصراف" className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
        <Loader2 size={16} className="animate-spin text-primary" />
        <span>جارٍ تحميل طلبات الحضور والانصراف...</span>
      </CardContent>
    );
  }
  if (loadError) {
    return (
      <CardContent role="alert" className="flex flex-col items-center gap-2 py-6 text-center">
        <p className="text-sm font-semibold text-foreground">تعذر تحميل طلبات الحضور والانصراف.</p>
        <p className="text-xs text-muted-foreground">{loadError}</p>
        <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={onRetry}><RefreshCw size={14} />إعادة المحاولة</Button>
      </CardContent>
    );
  }
  return <CardContent role="status" className="py-5 text-center text-sm text-muted-foreground">لا توجد طلبات حضور أو انصراف معلّقة حالياً.</CardContent>;
}

function RequestsSectionBody({ hasRequests, expanded, loading, loadError, onRetry, children }: RequestsSectionBodyProps) {
  if (!hasRequests) return <RequestsFeedback loading={loading} loadError={loadError} onRetry={onRetry} />;
  if (!expanded) return null;
  return <CardContent className="p-3 pt-3"><div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">{children}</div></CardContent>;
}

export default function PendingAttendanceRequestsBanner({ canEdit, onAttendanceChanged }: Props) {
  const { toast } = useToast();
  const [requests, setRequests] = useState<TelegramRiderRequestItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(true);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [approvingAll, setApprovingAll] = useState(false);

  // Photo preview modal state
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [activePhotoUrl, setActivePhotoUrl] = useState<string | null>(null);
  const [activeRiderName, setActiveRiderName] = useState<string>('');

  const fetchAttendanceRequests = useCallback(async () => {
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
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAttendanceRequests();
    const timer = setInterval(fetchAttendanceRequests, 30_000);
    return () => clearInterval(timer);
  }, [fetchAttendanceRequests]);

  const handleResolve = async (id: string, decision: 'approve' | 'reject') => {
    if (!canEdit) return;
    setResolvingId(id);
    try {
      await resolveTelegramRiderRequest(id, decision);
      toast({
        title: decision === 'approve' ? 'تم اعتماد الحضور' : 'تم رفض الطلب',
        description: 'تم تحديث سجل الحضور وإشعار المندوب بنجاح.',
      });
      fetchAttendanceRequests();
      onAttendanceChanged?.();
    } catch (err) {
      toast({
        title: 'تعذر تنفيذ القرار',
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
  const handleApproveAll = async () => {
    if (!canEdit || requests.length === 0) return;
    setApprovingAll(true);
    const failures: { id: string; riderName: string; reason: string }[] = [];
    let successCount = 0;
    try {
      for (const req of requests) {
        try {
          await resolveTelegramRiderRequest(req.id, 'approve');
          successCount += 1;
        } catch (err) {
          failures.push({
            id: req.id,
            riderName: req.employees?.name ?? 'مندوب',
            reason: getErrorMessage(err),
          });
        }
      }

      if (successCount === 0) {
        toast({
          title: 'تعذر اعتماد أي طلب',
          description: failures[0]?.reason ?? 'لم يتم اعتماد أي طلب حضور.',
          variant: 'destructive',
        });
      } else if (failures.length > 0) {
        toast({
          title: `تم اعتماد ${successCount} من ${requests.length} طلب`,
          description: `تعذر اعتماد ${failures.length} طلب: ${failures.map((f) => f.riderName).join('، ')}.`,
          variant: 'destructive',
        });
      } else {
        toast({
          title: 'تم اعتماد جميع الطلبات',
          description: `تم اعتماد ${successCount} طلب حضور بنجاح.`,
        });
      }

      fetchAttendanceRequests();
      onAttendanceChanged?.();
    } finally {
      setApprovingAll(false);
    }
  };

  // Identified by request id, not Telegram file id: the server authorizes the
  // request and returns the image itself, so no bot token reaches the browser.
  const handleOpenPhoto = async (requestId: string, riderName: string) => {
    setActiveRiderName(riderName);
    setPhotoModalOpen(true);
    setPhotoLoading(true);
    setActivePhotoUrl(null);
    try {
      const res = await getTelegramRequestPhoto(requestId);
      if (res?.data_url) {
        setActivePhotoUrl(res.data_url);
      } else {
        toast({
          title: 'تعذر جلب الصورة',
          description: 'قد تكون الصورة منتهية الصلاحية على خوادم تليجرام.',
          variant: 'destructive',
        });
      }
    } catch (err) {
      toast({
        title: 'خطأ في تحميل الصورة',
        description: getErrorMessage(err),
        variant: 'destructive',
      });
    } finally {
      setPhotoLoading(false);
    }
  };

  return (
    <>
      <Card className="overflow-hidden border-border/70 shadow-sm mb-3">
        <div className="p-3 px-4 flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-border/60 bg-muted/20">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-primary font-bold">
              <Camera size={18} />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-foreground">
                  طلبات الحضور والانصراف
                </h3>
                <Badge variant="outline" className="text-xs font-bold px-2 py-0.5">
                  {requests.length} بانتظار الاعتماد
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground">
                راجع طلبات الحضور والانصراف الواردة عبر تليجرام واعتمدها لتحديث السجل مباشرة.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canEdit && requests.length > 0 && (
              <Button
                size="sm"
                onClick={handleApproveAll}
                disabled={approvingAll || loading}
                className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold h-8"
              >
                {approvingAll ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                <span>اعتماد الكل ({requests.length})</span>
              </Button>
            )}
            <RequestsToggle
              hasRequests={requests.length > 0}
              expanded={expanded}
              loading={loading}
              onToggle={() => setExpanded(!expanded)}
              onRefresh={fetchAttendanceRequests}
            />
          </div>
        </div>

        <RequestsSectionBody
          hasRequests={requests.length > 0}
          expanded={expanded}
          loading={loading}
          loadError={loadError}
          onRetry={fetchAttendanceRequests}
        >
              {requests.map((req) => {
                const isResolving = resolvingId === req.id;
                const riderName = req.employees?.name ?? 'مندوب غير محدد';
                const timeStr = req.created_at
                  ? new Date(req.created_at).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' })
                  : '';
                const dateStr = req.requested_date || (req.created_at ? req.created_at.slice(0, 10) : '');

                return (
                  <div
                    key={req.id}
                    className="flex flex-col justify-between rounded-xl border border-border/70 bg-card p-3 shadow-xs hover:border-amber-500/40 transition-colors gap-2.5"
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
                          <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground mt-0.5">
                            <Clock size={11} />
                            <span>{timeStr}</span>
                            <span>•</span>
                            <span>{dateStr}</span>
                          </div>
                        </div>
                      </div>

                      {req.request_type === 'check_in' && (
                        <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 text-[10px] shrink-0">
                          حضور 🟢
                        </Badge>
                      )}
                      {req.request_type === 'check_out' && (
                        <Badge className="bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 text-[10px] shrink-0">
                          انصراف 🔴
                        </Badge>
                      )}
                      {req.request_type === 'attendance_correction' && (
                        <Badge className="bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 text-[10px] shrink-0">
                          تصحيح ✍️
                        </Badge>
                      )}
                    </div>

                    {req.description && (
                      <p className="text-[11px] text-muted-foreground bg-muted/30 p-1.5 px-2 rounded-md line-clamp-2">
                        {req.description}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40 mt-auto">
                      {req.telegram_photo_file_id ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => handleOpenPhoto(req.id, riderName)}
                          className="h-7 px-2 text-[11px] font-semibold gap-1 text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20"
                        >
                          <ImageIcon size={12} />
                          <span>عرض الصورة 📷</span>
                        </Button>
                      ) : (
                        <span className="text-[10px] text-muted-foreground italic">بدون صورة</span>
                      )}

                      {canEdit && (
                        <div className="flex items-center gap-1 ms-auto">
                          <Button
                            variant="default"
                            size="sm"
                            disabled={isResolving || approvingAll}
                            onClick={() => handleResolve(req.id, 'approve')}
                            className="h-7 px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold gap-1"
                          >
                            {isResolving ? <Loader2 size={11} className="animate-spin" /> : <Check size={12} />}
                            <span>اعتماد</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={isResolving || approvingAll}
                            onClick={() => handleResolve(req.id, 'reject')}
                            className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                            title="رفض"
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
      </Card>

      {/* Photo Preview Lightbox Dialog */}
      <Dialog open={photoModalOpen} onOpenChange={setPhotoModalOpen}>
        <DialogContent className="max-w-md p-4">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <Camera size={16} className="text-amber-500" />
              <span>إثبات حضور المندوب: {activeRiderName}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              الصورة الملتقطة عبر تليجرام في وقت تسجيل الحضور
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-center min-h-[260px] max-h-[420px] rounded-xl overflow-hidden bg-muted/40 border border-border/60 relative">
            {photoLoading && (
              <div className="flex flex-col items-center gap-2 text-muted-foreground">
                <Loader2 size={24} className="animate-spin text-primary" />
                <span className="text-xs">جارٍ تحميل الصورة من تليجرام...</span>
              </div>
            )}

            {!photoLoading && activePhotoUrl && (
              <img
                src={activePhotoUrl}
                alt={`إثبات حضور ${activeRiderName}`}
                className="w-full h-full object-contain rounded-lg"
              />
            )}

            {!photoLoading && !activePhotoUrl && (
              <div className="text-center p-4 text-xs text-muted-foreground">
                ⚠️ تعذر عرض الصورة.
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
                  <span>فتح بالحجم الكامل</span>
                </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPhotoModalOpen(false)}
              className="h-8 text-xs ms-auto"
            >
              إغلاق
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
