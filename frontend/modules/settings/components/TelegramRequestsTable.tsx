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
} from 'lucide-react';
import { Button } from '@shared/components/ui/button';
import { Badge } from '@shared/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@shared/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@shared/components/ui/select';
import { useToast } from '@shared/hooks/use-toast';
import {
  getTelegramRiderRequests,
  resolveTelegramRiderRequest,
  type TelegramRiderRequestItem,
} from '@services/telegramService';
import { getErrorMessage } from '@services/serviceError';

interface Props {
  canEdit: boolean;
  onRequestResolved?: () => void;
  onPendingCountChange?: (count: number) => void;
}

export default function TelegramRequestsTable({ canEdit, onRequestResolved, onPendingCountChange }: Props) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'resolved' | 'rejected'>('pending');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [requests, setRequests] = useState<TelegramRiderRequestItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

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

  const filteredRequests = requests.filter((r) => {
    if (typeFilter !== 'all' && r.request_type !== typeFilter) return false;
    return true;
  });

  const getRequestBadge = (type: string) => {
    switch (type) {
      case 'check_in':
        return (
          <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 gap-1">
            <CheckCircle2 className="h-3.5 w-3.5" /> تسجيل حضور
          </Badge>
        );
      case 'check_out':
        return (
          <Badge className="bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 gap-1">
            <Clock className="h-3.5 w-3.5" /> تسجيل انصراف
          </Badge>
        );
      case 'iban_update':
        return (
          <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 gap-1">
            <CreditCard className="h-3.5 w-3.5" /> تحديث آيبان
          </Badge>
        );
      case 'attendance_correction':
        return (
          <Badge className="bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 gap-1">
            <Calendar className="h-3.5 w-3.5" /> تصحيح حضور
          </Badge>
        );
      case 'vehicle_fault':
        return (
          <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 gap-1">
            <Wrench className="h-3.5 w-3.5" /> بلاغ عطل مركبة
          </Badge>
        );
      default:
        return <Badge variant="outline">{type}</Badge>;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'pending':
        return (
          <Badge variant="outline" className="border-amber-500 text-amber-600 bg-amber-50 dark:bg-amber-950/40 gap-1">
            <Clock className="h-3 w-3 animate-pulse" /> بانتظار الاعتماد
          </Badge>
        );
      case 'resolved':
        return (
          <Badge variant="outline" className="border-emerald-500 text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 gap-1">
            <CheckCircle2 className="h-3 w-3" /> تم القبول
          </Badge>
        );
      case 'rejected':
        return (
          <Badge variant="outline" className="border-red-500 text-red-600 bg-red-50 dark:bg-red-950/40 gap-1">
            <XCircle className="h-3 w-3" /> تم الرفض
          </Badge>
        );
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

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
            </SelectContent>
          </Select>

          <Button variant="outline" size="icon" onClick={fetchRequests} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </CardHeader>

      <CardContent>
        {loading ? (
          <div className="py-12 text-center text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin mx-auto mb-2 text-primary" />
            جارِ تحميل طلبات المندوبين...
          </div>
        ) : loadError ? (
          <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 py-10 text-center">
            <XCircle className="mx-auto mb-2 size-9 text-destructive" />
            <p className="font-semibold text-foreground">تعذر تحميل طلبات المناديب</p>
            <p className="mt-1 text-sm text-muted-foreground">{loadError}</p>
            <Button type="button" variant="outline" size="sm" className="mt-4 gap-2" onClick={fetchRequests}>
              <RefreshCw className="size-4" /> إعادة المحاولة
            </Button>
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground border-2 border-dashed rounded-xl bg-slate-50/50 dark:bg-slate-900/50">
            <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto mb-2" />
            <p className="font-semibold text-base">لا توجد طلبات في هذه القائمة حالياً</p>
            <p className="text-sm">أي طلب جديد من المندوبين سيظهر هنا فوراً لإدارته.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm border-collapse">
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
                    {/* Employee Info */}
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

                    {/* Request Type */}
                    <td className="py-3.5 px-4">{getRequestBadge(req.request_type)}</td>

                    {/* Request Details */}
                    <td className="py-3.5 px-4 max-w-xs dir-rtl">
                      <div className="space-y-1">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{req.description}</p>
                        {req.new_iban && (
                          <div className="text-xs font-mono bg-slate-100 dark:bg-slate-800 p-1.5 rounded text-emerald-600 font-semibold dir-ltr text-right">
                            {req.new_iban}
                          </div>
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
                    </td>

                    {/* Date */}
                    <td className="py-3.5 px-4 text-xs text-muted-foreground whitespace-nowrap">
                      {new Date(req.created_at).toLocaleString('ar-SA', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </td>

                    {/* Status */}
                    <td className="py-3.5 px-4">{getStatusBadge(req.status)}</td>

                    {/* Action buttons */}
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      {req.status === 'pending' ? (
                        <div className="flex items-center justify-center gap-2">
                          <Button
                            size="sm"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold h-8 px-3 gap-1 shadow-sm"
                            disabled={!canEdit || resolvingId === req.id}
                            onClick={() => handleResolve(req.id, 'approve')}
                          >
                            {resolvingId === req.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Check className="h-4 w-4" />
                            )}
                            قبول
                          </Button>

                          <Button
                            size="sm"
                            variant="destructive"
                            className="h-8 px-3 gap-1 font-bold shadow-sm"
                            disabled={!canEdit || resolvingId === req.id}
                            onClick={() => handleResolve(req.id, 'reject')}
                          >
                            {resolvingId === req.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <X className="h-4 w-4" />
                            )}
                            رفض
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400 font-medium">
                          تم الحسم بواسطة {req.resolution_note || 'الإدارة'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
