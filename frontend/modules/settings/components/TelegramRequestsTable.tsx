import React, { useState, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  User,
  CreditCard,
  Wrench,
  Calendar,
  RefreshCw,
  Check,
  X,
  Loader2,
  UserCog,
  Phone,
  Languages,
  IdCard,
  BadgeCheck,
  CarFront,
  UserSquare2,
  Eye,
  FileText,
  Megaphone,
} from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Badge } from '@shared/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@shared/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@shared/components/ui/dialog';
import { useToast } from '@shared/hooks/use-toast';
import {
  getTelegramRiderRequests,
  resolveTelegramRiderRequest,
  getTelegramRequestPhoto,
  type TelegramRiderRequestItem,
} from '@services/telegramService';
import { getErrorMessage } from '@services/serviceError';
import { ARABIC_LOCALE } from '@shared/lib/formatters';
import { Skeleton, SkeletonPage } from '@shared/components/ui/skeleton';
import { tl, useTl, tl as tlNow } from '@app/i18n/literals';

/** The four T3 request types that carry a document (photo or PDF) instead of plain text. */
const DOCUMENT_REQUEST_TYPES = new Set([
  'document_update_id',
  'document_update_iqama',
  'document_update_license',
  'document_update_personal',
]);

/**
 * Icon/color/label per request type, keyed by type — a lookup table rather than
 * a growing switch, so a 13th type is one more entry instead of one more branch
 * pushing the render function's cognitive complexity over the project's limit.
 */
const REQUEST_TYPE_BADGE_CONFIG: Record<string, { className: string; icon: typeof CheckCircle2; label: string }> = {
  check_in: { className: 'bg-success/10 text-success', icon: CheckCircle2, get label() { return tl('تسجيل حضور'); } },
  check_out: { className: 'bg-destructive/10 text-destructive', icon: Clock, get label() { return tl('تسجيل انصراف'); } },
  iban_update: { className: 'bg-success/10 text-success', icon: CreditCard, get label() { return tl('تحديث آيبان'); } },
  attendance_correction: { className: 'bg-primary/10 text-primary', icon: Calendar, get label() { return tl('تصحيح حضور'); } },
  vehicle_fault: { className: 'bg-warning/10 text-warning', icon: Wrench, get label() { return tl('بلاغ عطل مركبة'); } },
  name_change: { className: 'bg-info/10 text-info', icon: UserCog, get label() { return tl('تغيير اسم'); } },
  phone_change: { className: 'bg-primary/10 text-primary', icon: Phone, get label() { return tl('تغيير جوال'); } },
  language_change: { className: 'bg-primary/10 text-primary', icon: Languages, get label() { return tl('تغيير لغة'); } },
  document_update_id: { className: 'bg-success/10 text-success', icon: IdCard, get label() { return tl('تحديث هوية'); } },
  document_update_iqama: { className: 'bg-info/10 text-info', icon: BadgeCheck, get label() { return tl('تحديث إقامة'); } },
  document_update_license: { className: 'bg-warning/10 text-warning', icon: CarFront, get label() { return tl('تحديث رخصة'); } },
  document_update_personal: { className: 'bg-destructive/10 text-destructive', icon: UserSquare2, get label() { return tl('تحديث صورة شخصية'); } },
};

/** Renders a request-type badge from the config table above, or a plain fallback for an unknown type. */
function renderRequestBadge(type: string) {
  const config = REQUEST_TYPE_BADGE_CONFIG[type];
  if (!config) return <Badge variant="outline">{type}</Badge>;
  const Icon = config.icon;
  return (
    <Badge className={`${config.className} gap-1`}>
      <Icon className="h-3.5 w-3.5" /> {config.label}
    </Badge>
  );
}

const STATUS_BADGE_CONFIG: Record<string, { className: string; icon: typeof Clock; label: string }> = {
  pending: { className: 'border-warning text-warning bg-warning/10', icon: Clock, get label() { return tl('بانتظار الاعتماد'); } },
  resolved: { className: 'border-success text-success bg-success/10', icon: CheckCircle2, get label() { return tl('تم القبول'); } },
  rejected: { className: 'border-destructive text-destructive bg-destructive/10', icon: XCircle, get label() { return tl('تم الرفض'); } },
};

function renderStatusBadge(status: string) {
  const config = STATUS_BADGE_CONFIG[status];
  if (!config) return <Badge variant="secondary">{status}</Badge>;
  const Icon = config.icon;
  return (
    <Badge variant="outline" className={`${config.className} gap-1`}>
      <Icon className="h-3 w-3" /> {config.label}
    </Badge>
  );
}

/**
 * The "تفاصيل الطلب" cell: whichever of these fields the request actually
 * carries, given its type. Split out of the table component so this cell's own
 * branching (one per possible field) does not count against the table
 * component's cognitive-complexity budget.
 */
function RequestDetailsCell({ req, onPreview }: Readonly<{ req: TelegramRiderRequestItem; onPreview: (requestId: string) => void }>) {
  const tl = useTl();
  return (
    <div className="space-y-1">
      <p className="font-semibold text-foreground">{req.description}</p>
      {req.new_iban && (
        <div className="text-xs font-mono bg-muted p-1.5 rounded text-success font-semibold text-start">
          <span dir="ltr" className="inline-block">{req.new_iban}</span>
        </div>
      )}
      {req.proposed_name && (
        <div className="text-xs font-mono bg-muted p-1.5 rounded text-info font-semibold text-start">
          {req.proposed_name}
        </div>
      )}
      {req.proposed_phone && (
        <div className="text-xs font-mono bg-muted p-1.5 rounded text-primary font-semibold text-start">
          <span dir="ltr" className="inline-block">{req.proposed_phone}</span>
        </div>
      )}
      {req.proposed_language && (
        <div className="text-xs font-mono bg-muted p-1.5 rounded text-primary font-semibold text-start">
          {req.proposed_language === 'ar' ? tl('العربية') : tl('الإنجليزية')}
        </div>
      )}
      {DOCUMENT_REQUEST_TYPES.has(req.request_type) && req.telegram_photo_file_id && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 gap-1 px-2 text-xs"
          onClick={() => onPreview(req.id)}
        >
          <Eye className="h-3 w-3" />{' '}{tl('معاينة')}
        </Button>
      )}
      {req.campaign_id && (
        <Badge variant="outline" className="text-xs font-normal">
          <Megaphone className="h-3 w-3" aria-hidden />{' '}{tl('من حملة')}
        </Badge>
      )}
      {req.requested_date && (
        <div className="text-xs text-muted-foreground">
          {tl('تاريخ المطلوب: {{requested_date}}', { requested_date: req.requested_date })}
        </div>
      )}
      {req.vehicles && (
        <div className="text-xs text-muted-foreground">
          {tl('المركبة: {{plate_number}}', { plate_number: req.vehicles.plate_number })}
        </div>
      )}
    </div>
  );
}

interface Props {
  canEdit: boolean;
  onRequestResolved?: () => void;
  onPendingCountChange?: (count: number) => void;
}

interface RequestActionsCellProps {
  req: TelegramRiderRequestItem;
  canEdit: boolean;
  resolvingId: string | null;
  onResolve: (id: string, decision: 'approve' | 'reject') => void;
}

/** Approve/reject buttons for a pending request, or the resolution note once it's decided. */
function RequestActionsCell({ req, canEdit, resolvingId, onResolve }: Readonly<RequestActionsCellProps>) {
  const tl = useTl();
  if (req.status !== 'pending') {
    return (
      <span className="text-xs text-muted-foreground font-medium">
        {tl('تم الحسم بواسطة')}{' '}{req.resolution_note || tl('الإدارة')}
      </span>
    );
  }
  const isResolving = resolvingId === req.id;
  return (
    <div className="flex items-center justify-center gap-2">
      <Button
        size="sm"
        className="bg-success hover:bg-success/90 text-success-foreground font-bold h-8 px-3 gap-1 shadow-sm"
        disabled={!canEdit || isResolving}
        onClick={() => onResolve(req.id, 'approve')}
      >
        {isResolving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-4 w-4" />}
        {tl('قبول')}
      </Button>
      <Button
        size="sm"
        variant="destructive"
        className="h-8 px-3 gap-1 font-bold shadow-sm"
        disabled={!canEdit || isResolving}
        onClick={() => onResolve(req.id, 'reject')}
      >
        {isResolving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-4 w-4" />}
        {tl('رفض')}
      </Button>
    </div>
  );
}

interface RequestsTableBodyProps {
  loading: boolean;
  loadError: string | null;
  filteredRequests: TelegramRiderRequestItem[];
  canEdit: boolean;
  resolvingId: string | null;
  onRetry: () => void;
  onResolve: (id: string, decision: 'approve' | 'reject') => void;
  onPreview: (requestId: string) => void;
}

type RequestRowProps = Pick<RequestsTableBodyProps, 'canEdit' | 'resolvingId' | 'onResolve' | 'onPreview'> & {
  req: TelegramRiderRequestItem;
};

function RequestEmployee({ req }: Readonly<Pick<RequestRowProps, 'req'>>) {
  const tl = useTl();
  return (
    <div className="flex items-center gap-2">
      <div className="p-2 bg-muted rounded-full text-foreground">
        <User className="h-4 w-4" />
      </div>
      <div>
        <div className="font-bold">{req.employees?.name || tl('مندوب غير مسمّى')}</div>
        <div className="text-xs text-muted-foreground text-start">
          <span dir="ltr" className="inline-block">
            {req.employees?.phone_number || (req.employees?.telegram_username ? `@${req.employees.telegram_username}` : tl('تليجرام'))}
          </span>
        </div>
      </div>
    </div>
  );
}

function RequestRow({ req, canEdit, resolvingId, onResolve, onPreview }: Readonly<RequestRowProps>) {
  return (
    <tr className="hover:bg-muted/50 transition-colors">
      <td className="py-3.5 px-1.5 font-medium">
        <RequestEmployee req={req} />
      </td>
      <td className="py-3.5 px-1.5">{renderRequestBadge(req.request_type)}</td>
      <td className="py-3.5 px-1.5 max-w-xs">
        <RequestDetailsCell req={req} onPreview={onPreview} />
      </td>
      <td className="py-3.5 px-1.5 text-xs text-muted-foreground whitespace-nowrap">
        {new Date(req.created_at).toLocaleString(
          document.documentElement.lang === 'en' ? 'en-US' : ARABIC_LOCALE,
          { dateStyle: 'short', timeStyle: 'short' },
        )}
      </td>
      <td className="py-3.5 px-1.5">{renderStatusBadge(req.status)}</td>
      <td className="py-3.5 px-1.5 text-center whitespace-nowrap">
        <RequestActionsCell req={req} canEdit={canEdit} resolvingId={resolvingId} onResolve={onResolve} />
      </td>
    </tr>
  );
}

/** The card body's four mutually-exclusive states: loading, error, empty, or the table itself. */
function RequestsTableBody({
  loading, loadError, filteredRequests, canEdit, resolvingId, onRetry, onResolve, onPreview,
}: Readonly<RequestsTableBodyProps>) {
  const tl = useTl();
  if (loading) {
    return (
      <SkeletonPage label={tl('جارِ تحميل طلبات المندوبين…')} variant="section" />
    );
  }
  if (loadError) {
    return (
      <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 py-10 text-center">
        <XCircle className="mx-auto mb-2 size-9 text-destructive" />
        <p className="font-semibold text-foreground">{tl('تعذر تحميل طلبات المناديب')}</p>
        <p className="mt-1 text-sm text-muted-foreground">{loadError}</p>
        <Button type="button" variant="outline" size="sm" className="mt-4 gap-2" onClick={onRetry}>
          <RefreshCw className="size-4" />{' '}{tl('إعادة المحاولة')}
        </Button>
      </div>
    );
  }
  if (filteredRequests.length === 0) {
    return (
      <div className="py-12 text-center text-muted-foreground border-2 border-dashed rounded-xl bg-muted/50">
        <CheckCircle2 className="h-10 w-10 text-success mx-auto mb-2" />
        <p className="font-semibold text-base">{tl('لا توجد طلبات في هذه القائمة حالياً')}</p>
        <p className="text-sm">{tl('أي طلب جديد من المندوبين سيظهر هنا فوراً لإدارته.')}</p>
      </div>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-start text-sm border-collapse">
        <thead>
          <tr className="border-b bg-muted text-muted-foreground font-semibold">
            <th className="py-3 px-1.5">{tl('المندوب')}</th>
            <th className="py-3 px-1.5">{tl('نوع الطلب')}</th>
            <th className="py-3 px-1.5">{tl('تفاصيل الطلب')}</th>
            <th className="py-3 px-1.5">{tl('تاريخ الطلب')}</th>
            <th className="table-col-compact py-3 px-1.5">{tl('الحالة')}</th>
            <th className="py-3 px-1.5 text-center">{tl('القرارات والتنفيذ')}</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {filteredRequests.map((req) => (
            <RequestRow key={req.id} req={req} canEdit={canEdit} resolvingId={resolvingId}
              onResolve={onResolve} onPreview={onPreview} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function TelegramRequestsTable({ canEdit, onRequestResolved, onPendingCountChange }: Props) {
  const tl = useTl();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'resolved' | 'rejected'>('pending');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [requests, setRequests] = useState<TelegramRiderRequestItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<{ content_type: string; data_url: string } | null>(null);

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await getTelegramRiderRequests(statusFilter);
      setRequests(data);
      if (statusFilter === 'pending') onPendingCountChange?.(data.length);
    } catch (err) {
      setLoadError(getErrorMessage(err));
      toast({
        title: tlNow('خطأ في تحميل الطلبات'),
        description: getErrorMessage(err),
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [onPendingCountChange, statusFilter, toast]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  const handleResolve = async (id: string, decision: 'approve' | 'reject') => {
    if (!canEdit) return;
    setResolvingId(id);
    try {
      await resolveTelegramRiderRequest(id, decision);
      toast({
        title: decision === 'approve' ? tl('تمت الموافقة على الطلب') : tl('تم رفض الطلب'),
        description: tl('تم تحديث حالة الطلب وإرسال إشعار للمندوب بنجاح.'),
      });
      fetchRequests();
      if (onRequestResolved) onRequestResolved();
    } catch (err) {
      toast({
        title: tl('تعذر تنفيذ القرار'),
        description: getErrorMessage(err),
        variant: 'destructive',
      });
    } finally {
      setResolvingId(null);
    }
  };

  const handlePreview = async (requestId: string) => {
    setPreviewOpen(true);
    setPreviewLoading(true);
    setPreviewError(null);
    setPreviewData(null);
    try {
      const result = await getTelegramRequestPhoto(requestId);
      setPreviewData(result);
    } catch (err) {
      setPreviewError(getErrorMessage(err, tl('تعذر تحميل مرفق الطلب.')));
    } finally {
      setPreviewLoading(false);
    }
  };

  const filteredRequests = requests.filter((r) => {
    if (typeFilter !== 'all' && r.request_type !== typeFilter) return false;
    return true;
  });

  return (
    <Card className="shadow-sm border">
      <CardHeader className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4">
        <div>
          <CardTitle className="text-xl font-bold flex items-center gap-2">
            {tl('طلبات المندوبين عبر التليجرام')}
          </CardTitle>
          <CardDescription>
            {tl('إدارة واعتماد طلبات تصحيح الحضور، الأعطال، والآيبان مع التحديث الفوري المتبادل.')}
          </CardDescription>
        </div>

        {/* Filters and Refresh */}
        <div className="flex items-center gap-2 flex-wrap">
          <Select value={statusFilter} onValueChange={(val) => setStatusFilter(val as 'all' | 'pending' | 'resolved' | 'rejected')}>
            <SelectTrigger className="w-[140px] text-sm">
              <SelectValue placeholder={tl('الحالة')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="pending">{tl('المعلقة فقط')}</SelectItem>
              <SelectItem value="resolved">{tl('المقبولة')}</SelectItem>
              <SelectItem value="rejected">{tl('المرفوضة')}</SelectItem>
              <SelectItem value="all">{tl('جميع الحالات')}</SelectItem>
            </SelectContent>
          </Select>

          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-[150px] text-sm">
              <SelectValue placeholder={tl('نوع الطلب')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{tl('جميع الأنواع')}</SelectItem>
              <SelectItem value="check_in">{tl('تسجيل حضور')}</SelectItem>
              <SelectItem value="check_out">{tl('تسجيل انصراف')}</SelectItem>
              <SelectItem value="iban_update">{tl('تحديث آيبان')}</SelectItem>
              <SelectItem value="attendance_correction">{tl('تصحيح حضور')}</SelectItem>
              <SelectItem value="vehicle_fault">{tl('بلاغ عطل')}</SelectItem>
              <SelectItem value="name_change">{tl('تغيير اسم')}</SelectItem>
              <SelectItem value="phone_change">{tl('تغيير جوال')}</SelectItem>
              <SelectItem value="language_change">{tl('تغيير لغة')}</SelectItem>
              <SelectItem value="document_update_id">{tl('تحديث هوية')}</SelectItem>
              <SelectItem value="document_update_iqama">{tl('تحديث إقامة')}</SelectItem>
              <SelectItem value="document_update_license">{tl('تحديث رخصة')}</SelectItem>
              <SelectItem value="document_update_personal">{tl('تحديث صورة شخصية')}</SelectItem>
            </SelectContent>
          </Select>

          <Button variant="outline" size="icon" aria-label={tl('تحديث طلبات المندوبين')} onClick={fetchRequests} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </CardHeader>

      <CardContent>
        <RequestsTableBody
          loading={loading}
          loadError={loadError}
          filteredRequests={filteredRequests}
          canEdit={canEdit}
          resolvingId={resolvingId}
          onRetry={fetchRequests}
          onResolve={handleResolve}
          onPreview={handlePreview}
        />
      </CardContent>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-lg" dir="rtl">
          <DialogHeader>
            <DialogTitle>{tl('معاينة مرفق الطلب')}</DialogTitle>
          </DialogHeader>
          {previewLoading ? (
            <div role="status" aria-busy="true" className="py-2">
              <span className="sr-only">{tl('جارِ تحميل المرفق…')}</span>
              <Skeleton className="h-64 w-full rounded-lg" />
            </div>
          ) : previewError ? (
            <div role="alert" className="py-8 text-center text-sm font-semibold text-destructive">
              {previewError}
            </div>
          ) : previewData ? (
            previewData.content_type === 'application/pdf' ? (
              <div className="py-8 text-center">
                <a
                  href={previewData.data_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-4 py-2 text-sm font-bold text-primary hover:bg-primary/20"
                >
                  <FileText className="h-4 w-4" />{' '}{tl('فتح PDF')}
                </a>
              </div>
            ) : (
              <img
                src={previewData.data_url}
                alt={tl('مرفق الطلب')}
                className="max-h-[70vh] w-full rounded-lg border border-border object-contain"
              />
            )
          ) : null}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
