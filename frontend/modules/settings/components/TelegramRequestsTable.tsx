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
  check_in: { className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300', icon: CheckCircle2, label: 'تسجيل حضور' },
  check_out: { className: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300', icon: Clock, label: 'تسجيل انصراف' },
  iban_update: { className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300', icon: CreditCard, label: 'تحديث آيبان' },
  attendance_correction: { className: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300', icon: Calendar, label: 'تصحيح حضور' },
  vehicle_fault: { className: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300', icon: Wrench, label: 'بلاغ عطل مركبة' },
  name_change: { className: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300', icon: UserCog, label: 'تغيير اسم' },
  phone_change: { className: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300', icon: Phone, label: 'تغيير جوال' },
  language_change: { className: 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300', icon: Languages, label: 'تغيير لغة' },
  document_update_id: { className: 'bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300', icon: IdCard, label: 'تحديث هوية' },
  document_update_iqama: { className: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300', icon: BadgeCheck, label: 'تحديث إقامة' },
  document_update_license: { className: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300', icon: CarFront, label: 'تحديث رخصة' },
  document_update_personal: { className: 'bg-pink-100 text-pink-800 dark:bg-pink-950 dark:text-pink-300', icon: UserSquare2, label: 'تحديث صورة شخصية' },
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
  pending: { className: 'border-amber-500 text-amber-600 bg-amber-50 dark:bg-amber-950/40', icon: Clock, label: 'بانتظار الاعتماد' },
  resolved: { className: 'border-emerald-500 text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40', icon: CheckCircle2, label: 'تم القبول' },
  rejected: { className: 'border-red-500 text-red-600 bg-red-50 dark:bg-red-950/40', icon: XCircle, label: 'تم الرفض' },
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
  return (
    <div className="space-y-1">
      <p className="font-semibold text-slate-900 dark:text-slate-100">{req.description}</p>
      {req.new_iban && (
        <div className="text-xs font-mono bg-slate-100 dark:bg-slate-800 p-1.5 rounded text-emerald-600 font-semibold dir-ltr text-right">
          {req.new_iban}
        </div>
      )}
      {req.proposed_name && (
        <div className="text-xs font-mono bg-slate-100 dark:bg-slate-800 p-1.5 rounded text-sky-600 font-semibold text-right">
          {req.proposed_name}
        </div>
      )}
      {req.proposed_phone && (
        <div className="text-xs font-mono bg-slate-100 dark:bg-slate-800 p-1.5 rounded text-indigo-600 font-semibold dir-ltr text-right">
          {req.proposed_phone}
        </div>
      )}
      {req.proposed_language && (
        <div className="text-xs font-mono bg-slate-100 dark:bg-slate-800 p-1.5 rounded text-purple-600 font-semibold text-right">
          {req.proposed_language === 'ar' ? 'العربية' : 'الإنجليزية'}
        </div>
      )}
      {DOCUMENT_REQUEST_TYPES.has(req.request_type) && req.telegram_photo_file_id && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 gap-1 px-2 text-[11px]"
          onClick={() => onPreview(req.id)}
        >
          <Eye className="h-3 w-3" /> معاينة
        </Button>
      )}
      {req.campaign_id && (
        <Badge variant="outline" className="text-[10px] font-normal">
          🔔 من حملة
        </Badge>
      )}
      {req.requested_date && (
        <div className="text-xs text-slate-500">
          تاريخ المطلوب: {req.requested_date}
        </div>
      )}
      {req.vehicles && (
        <div className="text-xs text-slate-500">
          المركبة: {req.vehicles.plate_number}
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
  if (req.status !== 'pending') {
    return (
      <span className="text-xs text-slate-400 font-medium">
        تم الحسم بواسطة {req.resolution_note || 'الإدارة'}
      </span>
    );
  }
  const isResolving = resolvingId === req.id;
  return (
    <div className="flex items-center justify-center gap-2">
      <Button
        size="sm"
        className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-8 px-3 gap-1 shadow-sm"
        disabled={!canEdit || isResolving}
        onClick={() => onResolve(req.id, 'approve')}
      >
        {isResolving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-4 w-4" />}
        قبول
      </Button>
      <Button
        size="sm"
        variant="destructive"
        className="h-8 px-3 gap-1 font-bold shadow-sm"
        disabled={!canEdit || isResolving}
        onClick={() => onResolve(req.id, 'reject')}
      >
        {isResolving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-4 w-4" />}
        رفض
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

/** The card body's four mutually-exclusive states: loading, error, empty, or the table itself. */
function RequestsTableBody({
  loading, loadError, filteredRequests, canEdit, resolvingId, onRetry, onResolve, onPreview,
}: Readonly<RequestsTableBodyProps>) {
  if (loading) {
    return (
      <div className="py-12 text-center text-muted-foreground">
        <Loader2 className="h-8 w-8 animate-spin mx-auto mb-2 text-primary" />
        جارِ تحميل طلبات المندوبين...
      </div>
    );
  }
  if (loadError) {
    return (
      <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 py-10 text-center">
        <XCircle className="mx-auto mb-2 size-9 text-destructive" />
        <p className="font-semibold text-foreground">تعذر تحميل طلبات المناديب</p>
        <p className="mt-1 text-sm text-muted-foreground">{loadError}</p>
        <Button type="button" variant="outline" size="sm" className="mt-4 gap-2" onClick={onRetry}>
          <RefreshCw className="size-4" /> إعادة المحاولة
        </Button>
      </div>
    );
  }
  if (filteredRequests.length === 0) {
    return (
      <div className="py-12 text-center text-muted-foreground border-2 border-dashed rounded-xl bg-slate-50/50 dark:bg-slate-900/50">
        <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto mb-2" />
        <p className="font-semibold text-base">لا توجد طلبات في هذه القائمة حالياً</p>
        <p className="text-sm">أي طلب جديد من المندوبين سيظهر هنا فوراً لإدارته.</p>
      </div>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-start text-sm border-collapse">
        <thead>
          <tr className="border-b bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 font-semibold">
            <th className="py-3 px-4">المندوب</th>
            <th className="py-3 px-4">نوع الطلب</th>
            <th className="py-3 px-4">تفاصيل الطلب</th>
            <th className="py-3 px-4">تاريخ الطلب</th>
            <th className="py-3 px-4">الحالة</th>
            <th className="py-3 px-4 text-center">القرارات والتنفيذ</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {filteredRequests.map((req) => (
            <tr key={req.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors">
              <td className="py-3.5 px-4 font-medium">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-slate-100 dark:bg-slate-800 rounded-full text-slate-700 dark:text-slate-300">
                    <User className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="font-bold">{req.employees?.name || 'مندوب غير مسمّى'}</div>
                    <div className="text-xs text-muted-foreground dir-ltr text-right">
                      {req.employees?.phone_number || (req.employees?.telegram_username ? `@${req.employees.telegram_username}` : 'تليجرام')}
                    </div>
                  </div>
                </div>
              </td>
              <td className="py-3.5 px-4">{renderRequestBadge(req.request_type)}</td>
              <td className="py-3.5 px-4 max-w-xs dir-rtl">
                <RequestDetailsCell req={req} onPreview={onPreview} />
              </td>
              <td className="py-3.5 px-4 text-xs text-muted-foreground whitespace-nowrap">
                {new Date(req.created_at).toLocaleString('ar-SA', { dateStyle: 'short', timeStyle: 'short' })}
              </td>
              <td className="py-3.5 px-4">{renderStatusBadge(req.status)}</td>
              <td className="py-3.5 px-4 text-center whitespace-nowrap">
                <RequestActionsCell req={req} canEdit={canEdit} resolvingId={resolvingId} onResolve={onResolve} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function TelegramRequestsTable({ canEdit, onRequestResolved, onPendingCountChange }: Props) {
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
        title: 'خطأ في تحميل الطلبات',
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
        title: decision === 'approve' ? 'تمت الموافقة على الطلب' : 'تم رفض الطلب',
        description: 'تم تحديث حالة الطلب وإرسال إشعار للمندوب بنجاح.',
      });
      fetchRequests();
      if (onRequestResolved) onRequestResolved();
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

  const handlePreview = async (requestId: string) => {
    setPreviewOpen(true);
    setPreviewLoading(true);
    setPreviewError(null);
    setPreviewData(null);
    try {
      const result = await getTelegramRequestPhoto(requestId);
      setPreviewData(result);
    } catch (err) {
      setPreviewError(getErrorMessage(err, 'تعذر تحميل مرفق الطلب.'));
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
            📋 طلبات المندوبين عبر التليجرام
          </CardTitle>
          <CardDescription>
            إدارة واعتماد طلبات تصحيح الحضور، الأعطال، والآيبان مع التحديث الفوري المتبادل.
          </CardDescription>
        </div>

        {/* Filters and Refresh */}
        <div className="flex items-center gap-2 flex-wrap">
          <Select value={statusFilter} onValueChange={(val) => setStatusFilter(val as 'all' | 'pending' | 'resolved' | 'rejected')}>
            <SelectTrigger className="w-[140px] text-sm">
              <SelectValue placeholder="الحالة" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="pending">المعلقة فقط</SelectItem>
              <SelectItem value="resolved">المقبولة</SelectItem>
              <SelectItem value="rejected">المرفوضة</SelectItem>
              <SelectItem value="all">جميع الحالات</SelectItem>
            </SelectContent>
          </Select>

          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-[150px] text-sm">
              <SelectValue placeholder="نوع الطلب" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">جميع الأنواع</SelectItem>
              <SelectItem value="check_in">تسجيل حضور</SelectItem>
              <SelectItem value="check_out">تسجيل انصراف</SelectItem>
              <SelectItem value="iban_update">تحديث آيبان</SelectItem>
              <SelectItem value="attendance_correction">تصحيح حضور</SelectItem>
              <SelectItem value="vehicle_fault">بلاغ عطل</SelectItem>
              <SelectItem value="name_change">تغيير اسم</SelectItem>
              <SelectItem value="phone_change">تغيير جوال</SelectItem>
              <SelectItem value="language_change">تغيير لغة</SelectItem>
              <SelectItem value="document_update_id">تحديث هوية</SelectItem>
              <SelectItem value="document_update_iqama">تحديث إقامة</SelectItem>
              <SelectItem value="document_update_license">تحديث رخصة</SelectItem>
              <SelectItem value="document_update_personal">تحديث صورة شخصية</SelectItem>
            </SelectContent>
          </Select>

          <Button variant="outline" size="icon" aria-label="تحديث طلبات المندوبين" onClick={fetchRequests} disabled={loading}>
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
            <DialogTitle>معاينة مرفق الطلب</DialogTitle>
          </DialogHeader>
          {previewLoading ? (
            <div className="py-10 text-center text-muted-foreground">
              <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2" />
              جارِ تحميل المرفق...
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
                  <FileText className="h-4 w-4" /> فتح PDF
                </a>
              </div>
            ) : (
              <img
                src={previewData.data_url}
                alt="مرفق الطلب"
                className="max-h-[70vh] w-full rounded-lg border border-border object-contain"
              />
            )
          ) : null}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
