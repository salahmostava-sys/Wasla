import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { formatCurrency, todayISO } from '@shared/lib/formatters';

import { useQuery } from '@tanstack/react-query';
import { useToast } from '@shared/hooks/use-toast';
import { usePermissions } from '@shared/hooks/usePermissions';
import { violationService } from '@services/violationService';
import { authQueryUserId, useAuthQueryGate } from '@shared/hooks/useAuthQueryGate';
import { defaultQueryRetry } from '@shared/lib/query';
import { violationQueryKeys } from '@shared/lib/queryKeys/violations';
import type {
  VehicleSuggestion,
  DeductionRow,
  ViolationDataRow,
  ResultRow,
  ViolationRecord,
  ViolationForm,
  ViolationSortFieldKey,
  VehicleAssignmentForViolation,
} from '@modules/violations/types/violation.types';
import { getErrorMessage } from '@services/serviceError';
import {
  buildRentalPlateLookup,
  matchRentalPlate,
  type RentalVehiclePlate,
} from '@modules/violations/lib/rentalPlates';
import {
  assignmentStartMs,
  assignmentEndMs,
  formatViolationFormDateDisplay,
  getViolationSortValue,
} from '@modules/violations/lib/violationUtils';
import { useTl, tlKey, tl as tlNow } from '@app/i18n/literals';

const VIOLATION_DATE_REQUIRED_TITLE = tlKey('أدخل تاريخ المخالفة');
const VIOLATION_DATE_REQUIRED_DESC = tlKey('تاريخ المخالفة مطلوب');
// Stable reference: a fresh `[]` default each render re-triggers the sync effect forever while data is undefined.
const NO_VIOLATIONS: ViolationRecord[] = [];

export function useViolationTable() {
  const tl = useTl();
  const { toast } = useToast();
  const { enabled, userId } = useAuthQueryGate();
  const uid = authQueryUserId(userId);
  const { permissions: perms } = usePermissions('violation_resolver');
  const [form, setForm] = useState<ViolationForm>({
    plate_number: '',
    selected_vehicle_id: null,
    violation_datetime: '',
    violation_date_only: '',
    amount: '',
    note: '',
    place: '',
    use_time: true,
  });
  const [suggestions, setSuggestions] = useState<VehicleSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<ResultRow[] | null>(null);
  const [noVehicle, setNoVehicle] = useState(false);
  const [assigningEmployeeId, setAssigningEmployeeId] = useState<string | null>(null);
  const suggRef = useRef<HTMLDivElement>(null);

  const [activeTab, setActiveTab] = useState<'search' | 'review' | 'saved' | 'rental'>('search');

  // ── Violations management table ──
  const [violations, setViolations] = useState<ViolationRecord[]>([]);
  const {
    data: violationsData = NO_VIOLATIONS,
    isLoading: violationsLoading,
    error: violationsError,
    refetch: refetchViolations,
  } = useQuery({
    queryKey: violationQueryKeys.table(uid),
    // Only the saved tab shows these rows; the default search tab no longer downloads every
    // fine on load. Once fetched, the cache keeps them for later visits to the tab.
    enabled: enabled && activeTab === 'saved',
    queryFn: async () => {
      const [rows, rentalVehicles]: [ViolationDataRow[], RentalVehiclePlate[]] = await Promise.all([
        violationService.getViolations(),
        violationService.getRentalVehiclePlates(),
      ]);
      const rentalPlates = buildRentalPlateLookup(rentalVehicles);
      return (rows || []).map((v) => {
        const rental = matchRentalPlate(v.violation_plate_number, v.incident_date ?? '', rentalPlates);
        return {
          id: v.id,
          employee_id: v.employee_id,
          employee_name: v.employees?.name || '—',
          national_id: v.employees?.national_id || null,
          violation_details: v.note || '—',
          incident_date: v.incident_date,
          amount: Number(v.amount) || 0,
          apply_month: v.apply_month,
          status: v.approval_status,
          payment_status: v.payment_status === 'paid' ? 'paid' as const : 'unpaid' as const,
          payroll_note: v.payroll_note ?? '',
          linked_advance_id: v.linked_advance_id ?? null,
          violation_number: v.violation_number ?? null,
          violation_time: v.violation_time ?? null,
          violation_city: v.violation_city ?? null,
          violation_description: v.violation_description ?? null,
          violation_plate_number: v.violation_plate_number ?? null,
          violation_vehicle_brand: v.violation_vehicle_brand ?? null,
          is_rental_vehicle: rental.isRental,
          rental_lessor_name: rental.lessorName || null,
        };
      });
    },
    retry: defaultQueryRetry,
    staleTime: 5 * 60_000,
  });

  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editViolationId, setEditViolationId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    amount: '',
    incident_date: '',
    note: '',
    apply_month: '',
    payment_status: 'unpaid' as 'unpaid' | 'paid',
  });
  const [editSaving, setEditSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deletingSearchDeductionId, setDeletingSearchDeductionId] = useState<string | null>(null);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [vSortField, setVSortField] = useState<ViolationSortFieldKey>('incident_date');
  const [vSortDir, setVSortDir] = useState<'asc' | 'desc'>('desc');
  const [savedSearch, setSavedSearch] = useState('');
  const [savedStatusFilter, setSavedStatusFilter] = useState<'all' | 'unpaid' | 'paid'>('all');

  const isAdvanceLegacyNote = useCallback(
    (details: string) => /تم التحويل لسلفة|معرّف السلفة:/u.test(details || ''),
    []
  );

  const isViolationConvertedToAdvance = useCallback(
    (v: ViolationRecord) => Boolean(v.linked_advance_id) || isAdvanceLegacyNote(v.violation_details),
    [isAdvanceLegacyNote]
  );

  const fetchViolations = useCallback(() => {
    refetchViolations().catch(() => {});
  }, [refetchViolations]);

  useEffect(() => {
    setViolations(violationsData);
  }, [violationsData]);

  useEffect(() => {
    if (!violationsError) return;
    const message =
      violationsError instanceof Error
        ? violationsError.message
        : tlNow('تعذر تحميل سجل المخالفات');
    toast({ title: tlNow('خطأ في التحميل'), description: message, variant: 'destructive' });
  }, [violationsError, toast]);


  // ── Vehicle autocomplete ──────────────────────────────────────────────────
  const suggestionsRequestId = useRef(0);
  const fetchSuggestions = useCallback(async (q: string) => {
    if (!q.trim()) { suggestionsRequestId.current += 1; setSuggestions([]); return; }
    const requestId = ++suggestionsRequestId.current;
    let data: Awaited<ReturnType<typeof violationService.findVehiclesByPlateQuery>> | null;
    try {
      data = await violationService.findVehiclesByPlateQuery(q);
    } catch {
      // Autocomplete is a convenience: a failed lookup just shows no suggestions
      // (the search button still requires a vehicle picked from the list).
      data = null;
    }
    // Discard the response if a newer request has since been issued, so a
    // slow, now-stale query can't overwrite the suggestions for what the
    // user has already typed.
    if (requestId !== suggestionsRequestId.current) return;
    setSuggestions(data || []);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      if (form.plate_number && !form.selected_vehicle_id) fetchSuggestions(form.plate_number);
    }, 200);
    return () => clearTimeout(t);
  }, [form.plate_number, form.selected_vehicle_id, fetchSuggestions]);

  // close dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (suggRef.current && !suggRef.current.contains(e.target as Node)) setShowSuggestions(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const selectVehicle = (v: VehicleSuggestion) => {
    setForm(f => ({ ...f, plate_number: v.plate_number, selected_vehicle_id: v.id }));
    setSuggestions([]);
    setShowSuggestions(false);
    setResults(null);
    setNoVehicle(false);
    setAssigningEmployeeId(null);
  };

  // ── Search handler ────────────────────────────────────────────────────────
  const handleSearch = async () => {
    // التحقق من رقم اللوحة
    const plate = form.plate_number.trim();
    if (!plate) { 
      toast({ title: tl('أدخل رقم اللوحة'), description: tl('رقم لوحة المركبة مطلوب'), variant: 'destructive' }); 
      return; 
    }
    
    // التأكد من اختيار المركبة من القائمة
    const vehicleId = form.selected_vehicle_id;
    if (!vehicleId) {
      toast({ title: tl('اختر المركبة من القائمة'), description: tl('يجب اختيار المركبة من القائمة المنسدلة لضمان مطابقة البيانات'), variant: 'destructive' });
      return;
    }

    // التحقق من التاريخ
    const dateVal = form.use_time ? form.violation_datetime : form.violation_date_only;
    if (!dateVal) { 
      toast({ title: VIOLATION_DATE_REQUIRED_TITLE, description: VIOLATION_DATE_REQUIRED_DESC, variant: 'destructive' }); 
      return; 
    }

    const violationDate = form.use_time
      ? (form.violation_datetime.split('T')[0] || '')
      : form.violation_date_only;
    if (!violationDate) { 
      toast({ title: VIOLATION_DATE_REQUIRED_TITLE, description: VIOLATION_DATE_REQUIRED_DESC, variant: 'destructive' }); 
      return; 
    }

    // التحقق من المبلغ
    const enteredAmount = Number.parseFloat(form.amount);
    if (!enteredAmount || enteredAmount <= 0) {
      toast({ title: tl('أدخل مبلغ المخالفة'), description: tl('مبلغ المخالفة مطلوب'), variant: 'destructive' });
      return;
    }

    setSearching(true); setResults(null); setNoVehicle(false); setAssigningEmployeeId(null);
    try {

    // Find vehicle(s) - now we require selected_vehicle_id
    const vehicleIds = [vehicleId];

    // Find assignments at that time
    const violationTs = form.use_time
      ? new Date(dateVal).toISOString()
      : new Date(dateVal + 'T12:00:00').toISOString();

    const assignments = await violationService.getAssignmentsByVehicleIds(vehicleIds);

    if (!assignments?.length) { 
      setSearching(false); 
      setResults([]); 
      toast({ title: tl('لا يوجد مندوب مسؤول'), description: tl('لم يتم تسليم المركبة لأي مندوب في هذا التاريخ'), variant: 'destructive' });
      return; 
    }

    const violationTime = new Date(violationTs).getTime();

    const typedAssignments: VehicleAssignmentForViolation[] = assignments;
    let matched = typedAssignments.filter((a) => {
      const start = assignmentStartMs(a);
      const end = assignmentEndMs(a);
      return violationTime >= start && violationTime <= end;
    });

    // if no exact match by timestamp, fallback to same day
    if (!matched.length && !form.use_time) {
      const dayStart = new Date(dateVal + 'T00:00:00').getTime();
      const dayEnd = new Date(dateVal + 'T23:59:59').getTime();
      matched = typedAssignments.filter((a) => {
        const start = assignmentStartMs(a);
        const end = assignmentEndMs(a);
        return start <= dayEnd && end >= dayStart;
      });
    }

    if (!matched.length) { 
      setSearching(false); 
      setResults([]); 
      toast({ title: tl('لا يوجد مندوب مسؤول'), description: tl('لم يتم تسليم المركبة لأي مندوب في هذا التوقيت المحدد'), variant: 'destructive' });
      return; 
    }

    const empIds = [...new Set(matched.map(a => a.employee_id))];

    // Existing external_deductions for this employee/date/amount
    const applyMonth = violationDate.substring(0, 7);
    const existingDeduction = await violationService.getExistingFineDeductions(empIds, violationDate, applyMonth);

    const recordedByEmployee = new Map<string, { id: string; amount: number }>();
    (existingDeduction as unknown as DeductionRow[] || []).forEach((d) => {
      const amt = Number(d.amount) || 0;
      if (amt === enteredAmount && !recordedByEmployee.has(d.employee_id)) {
        recordedByEmployee.set(d.employee_id, { id: d.id, amount: amt });
      }
    });

    const rows: ResultRow[] = matched.map((a) => {
      const vehiclePlate = a.vehicles?.plate_number || plate;
      const violationDetails = [
        vehiclePlate ? `لوحة: ${vehiclePlate}` : null,
        form.place ? `مكان: ${form.place}` : null,
      ].filter(Boolean).join(' — ');

      const rec = recordedByEmployee.get(a.employee_id) || null;
      return {
      assignment_id: a.id,
      employee_id: a.employee_id,
      employee_name: a.employees?.name || '—',
      national_id: a.employees?.national_id || null,
      violation_details: violationDetails || '—',
      violation_date: violationDate,
      amount: enteredAmount,
      status: rec ? 'recorded' : 'not_recorded',
      external_deduction_id: rec?.id || null,
    };
    });

    setResults(rows);
    } catch (e: unknown) {
      toast({ title: tl('تعذر البحث'), description: getErrorMessage(e, tl('حدث خطأ')), variant: 'destructive' });
    } finally {
      setSearching(false);
    }
  };

  // ── Assign violation ──────────────────────────────────────────────────────
  const handleAssign = async (row: ResultRow) => {
    const amt = row.amount;
    if (!amt || amt <= 0) { toast({ title: tl('أدخل مبلغ المخالفة'), variant: 'destructive' }); return; }
    if (row.status === 'recorded' && row.external_deduction_id) return;
    setAssigningEmployeeId(row.employee_id);
    const violationDate = row.violation_date;
    const noteText = [
      'مخالفة مرورية',
      row.violation_details,
      form.note || null,
    ].filter(Boolean).join(' - ');

    let inserted: { id: string };
    try {
      inserted = await violationService.createFineDeduction({
        employee_id: row.employee_id,
        amount: amt,
        type: 'fine',
        apply_month: violationDate.substring(0, 7),
        incident_date: violationDate,
        note: noteText,
        payroll_note: form.note.trim() || null,
        payment_status: 'unpaid',
        approval_status: 'approved',
      });
    } catch (e: unknown) {
      setAssigningEmployeeId(null);
      const message = getErrorMessage(e, tl('حدث خطأ'));
      toast({ title: tl('حدث خطأ'), description: message, variant: 'destructive' });
      return;
    }

    setAssigningEmployeeId(null);

    setResults(prev => {
      if (!prev) return prev;
      return prev.map(r => r.employee_id === row.employee_id
        ? { ...r, status: 'recorded', external_deduction_id: inserted?.id || r.external_deduction_id }
        : r
      );
    });

    toast({ title: tl('تم تسجيل المخالفة'), description: tl('على {{employee_name}}', { employee_name: row.employee_name }) });
    fetchViolations();
  };

  /** حذف مخالفة مُسجَّلة من نتائج الاستعلام (يعيد الصف إلى غير مسجّل) */
  const handleDeleteSearchResultRow = async (row: ResultRow) => {
    if (!row.external_deduction_id) return;
    if (!perms.can_delete) {
      toast({ title: tl('صلاحية غير كافية'), description: tl('ليس لديك صلاحية الحذف'), variant: 'destructive' });
      return;
    }
    // التأكيد يتم عبر DestructiveConfirmDialog في ViolationSearchTab قبل الاستدعاء.
    setDeletingSearchDeductionId(row.external_deduction_id);
    try {
      await violationService.deleteViolation(row.external_deduction_id);
    } catch (e: unknown) {
      setDeletingSearchDeductionId(null);
      const message = getErrorMessage(e, tl('حدث خطأ'));
      toast({ title: tl('تعذر الحذف'), description: message, variant: 'destructive' });
      return;
    }
    setDeletingSearchDeductionId(null);
    setResults((prev) => {
      if (!prev) return prev;
      return prev.map((r) =>
        r.assignment_id === row.assignment_id
          ? { ...r, status: 'not_recorded' as const, external_deduction_id: null }
          : r,
      );
    });
    fetchViolations();
    toast({ title: tl('تم الحذف'), description: tl('يمكنك إعادة التسجيل من البند إن لزم.') });
  };

  /** الانتقال لتبويب المخالفات المرحلة مع تمييز البحث لمراجعة السجل */
  const handleTransferSearchRowToSaved = (row: ResultRow) => {
    if (row.status !== 'recorded') {
      toast({ title: tl('سجّل المخالفة أولاً'), description: tl('اضغط «تأكيد» ثم استخدم «ترحيل للمرحلة».'), variant: 'destructive' });
      return;
    }
    setSavedSearch(row.employee_name);
    setSavedStatusFilter('all');
    setActiveTab('saved');
    fetchViolations();
    toast({ title: tl('تم الترحيل للمراجعة'), description: tl('البيانات تظهر في تبويب «المخالفات المرحلة».') });
  };

  const openEditViolation = (v: ViolationRecord) => {
    setEditViolationId(v.id);
    setEditForm({
      amount: String(v.amount ?? ''),
      incident_date: v.incident_date ?? '',
      note: v.payroll_note ?? '',
      apply_month: v.apply_month,
      payment_status: v.payment_status ?? 'unpaid',
    });
    setEditDialogOpen(true);
  };

  const handleSaveEdit = async () => {
    if (!editViolationId) return;
    const amount = Number.parseFloat(editForm.amount);
    if (!amount || amount <= 0) { toast({ title: tl('خطأ'), description: tl('أدخل مبلغ صحيح'), variant: 'destructive' }); return; }
    if (!editForm.incident_date) { toast({ title: tl('خطأ'), description: VIOLATION_DATE_REQUIRED_TITLE, variant: 'destructive' }); return; }
    if (!/^\d{4}-\d{2}$/.test(editForm.apply_month)) { toast({ title: tl('خطأ'), description: tl('اختر شهر الخصم'), variant: 'destructive' }); return; }

    setEditSaving(true);
    try {
      await violationService.updateViolation(editViolationId, {
        amount,
        incident_date: editForm.incident_date,
        payroll_note: editForm.note.trim() || null,
        apply_month: editForm.apply_month,
        payment_status: editForm.payment_status,
        approval_status: 'approved',
      });
    } catch (e: unknown) {
      setEditSaving(false);
      const message = getErrorMessage(e, tl('حدث خطأ'));
      toast({ title: tl('حدث خطأ'), description: message, variant: 'destructive' });
      return;
    }

    setEditSaving(false);

    setEditDialogOpen(false);
    setEditViolationId(null);
    fetchViolations();
    toast({ title: tl('تم الحفظ') });
  };

  /** يُستدعى بعد تأكيد الحوار في ViolationTable */
  const handleDeleteViolation = async (id: string) => {
    if (!perms.can_delete) {
      toast({ title: tl('صلاحية غير كافية'), description: tl('ليس لديك صلاحية الحذف'), variant: 'destructive' });
      return;
    }
    setDeletingId(id);
    try {
      await violationService.deleteViolation(id);
    } catch (e: unknown) {
      setDeletingId(null);
      const message = getErrorMessage(e, tl('حدث خطأ'));
      toast({ title: tl('حدث خطأ'), description: message, variant: 'destructive' });
      return;
    }
    setDeletingId(null);
    fetchViolations();
    toast({ title: tl('تم الحذف') });
  };

  /** يُستدعى بعد تأكيد الحوار في ViolationTable */
  const handleDeleteViolations = async (ids: string[]) => {
    if (!perms.can_delete || ids.length === 0) return;
    try {
      await violationService.deleteViolations(ids);
      await refetchViolations();
      toast({ title: tl('تم حذف المخالفات المحددة'), description: tl('{{idsCount}} مخالفة', { idsCount: ids.length }) });
    } catch (error) {
      toast({ title: tl('تعذّر الحذف'), description: getErrorMessage(error), variant: 'destructive' });
    }
  };

  const handleConvertToAdvance = async (v: ViolationRecord) => {
    if (!v.apply_month) { toast({ title: tl('خطأ'), description: tl('بيانات القسط غير مكتملة'), variant: 'destructive' }); return; }
    if (isViolationConvertedToAdvance(v)) {
      toast({ title: tl('تم التحويل مسبقاً'), description: tl('هذه المخالفة مسجّلة كسلفة بالفعل.'), variant: 'destructive' });
      return;
    }
    const today = todayISO();
    const violationDate = v.incident_date || today;
    const fullDetails = (v.violation_details ?? '').trim() || '—';

    const advanceNote = [
      `مخالفة مرورية بتاريخ ${violationDate}.`,
      `المبلغ: ${formatCurrency(v.amount)} — شهر الخصم: ${v.apply_month}`,
      '',
      'تفاصيل المخالفة (كاملة):',
      fullDetails,
      '',
      `تم إنشاء السلفة بتاريخ ${today}.`,
    ].join('\n');

    // Guard against converting the same fine multiple times
    const amountMin = v.amount - 0.01;
    const amountMax = v.amount + 0.01;
    let existingAdv: Awaited<ReturnType<typeof violationService.findMatchingAdvanceForFine>>;
    try {
      existingAdv = await violationService.findMatchingAdvanceForFine(v.employee_id, v.apply_month, amountMin, amountMax);
    } catch (e: unknown) {
      toast({ title: tl('حدث خطأ'), description: getErrorMessage(e, tl('تعذر التحقق من التحويل السابق')), variant: 'destructive' });
      return;
    }

    if (existingAdv.length > 0) {
      toast({ title: tl('تم التحويل مسبقاً'), description: tl('يوجد سلفة نشطة مطابقة لهذه المخالفة.'), variant: 'info' });
      return;
    }

    setConvertingId(v.id);
    let advInserted: { id: string };
    try {
      advInserted = await violationService.createAdvanceFromFine({
        employee_id: v.employee_id,
        amount: v.amount,
        disbursement_date: today,
        total_installments: 1,
        monthly_amount: v.amount,
        first_deduction_month: v.apply_month,
        note: advanceNote,
        status: 'active',
      });
    } catch (e: unknown) {
      setConvertingId(null);
      const message = getErrorMessage(e, tl('تعذر إنشاء السلفة'));
      toast({ title: tl('حدث خطأ'), description: message, variant: 'destructive' });
      return;
    }

    if (!advInserted?.id) {
      setConvertingId(null);
      toast({ title: tl('حدث خطأ'), description: tl('تعذر إنشاء السلفة'), variant: 'destructive' });
      return;
    }

    try {
      await violationService.createSingleInstallment({
        advance_id: advInserted.id,
        month_year: v.apply_month,
        amount: v.amount,
        status: 'pending',
      });
    } catch (e: unknown) {
      setConvertingId(null);
      // An advance without its installment is never deducted and blocks a retry
      // (the duplicate guard above matches it), so take it back out.
      let rolledBack = true;
      try {
        await violationService.deleteAdvanceById(advInserted.id);
      } catch {
        rolledBack = false;
      }
      const message = getErrorMessage(e, tl('حدث خطأ'));
      toast({
        title: tl('حدث خطأ'),
        description: rolledBack ? message : tl('تعذر إكمال التحويل وتعذر التراجع عن السلفة {{value}} — احذفها يدوياً.', { value: advInserted.id.slice(0, 8) }),
        variant: 'destructive',
      });
      return;
    }

    const appended = [
      fullDetails,
      '',
      `[تم التحويل لسلفة بتاريخ ${today} — معرّف السلفة: ${advInserted.id}]`,
    ].join('\n');

    try {
      await violationService.updateViolation(v.id, {
        note: appended,
        linked_advance_id: advInserted.id,
      });
    } catch {
      toast({ title: tl('تم إنشاء السلفة'), description: tl('تعذر ربط سجل المخالفة بالسلفة في النظام — راجع السجل يدوياً.'), variant: 'warning' });
    }
    setConvertingId(null);

    fetchViolations();
    toast({ title: tl('تم تحويل لسلفة'), description: tl('رقم السلفة: {{value}}…', { value: advInserted.id.slice(0, 8) }) });
  };

  const handlePaymentStatusChange = async (id: string, paymentStatus: 'paid' | 'unpaid') => {
    try {
      await violationService.updateViolation(id, {
        payment_status: paymentStatus,
        payment_date: paymentStatus === 'paid' ? todayISO() : null,
      });
      await fetchViolations();
      toast({ title: paymentStatus === 'paid' ? tl('تم تسجيل السداد') : tl('تم تسجيل عدم السداد') });
    } catch (error) {
      toast({ title: tl('تعذّر تحديث حالة السداد'), description: getErrorMessage(error), variant: 'destructive' });
    }
  };

  const sortedViolations = useMemo(() => {
    const rows = [...violations];
    rows.sort((a, b) => {
      const va = getViolationSortValue(a, vSortField, isViolationConvertedToAdvance);
      const vb = getViolationSortValue(b, vSortField, isViolationConvertedToAdvance);
      if (va < vb) return vSortDir === 'asc' ? -1 : 1;
      if (va > vb) return vSortDir === 'asc' ? 1 : -1;
      return 0;
    });
    return rows;
  }, [isViolationConvertedToAdvance, violations, vSortDir, vSortField]);

  const filteredSortedViolations = useMemo(() => {
    const query = savedSearch.trim().toLowerCase();
    const baseFiltered = sortedViolations.filter((row) => {
      if (savedStatusFilter !== 'all' && row.payment_status !== savedStatusFilter) return false;
      if (!query) return true;
      return row.employee_name.toLowerCase().includes(query)
        || row.violation_details.toLowerCase().includes(query);
    });
    return baseFiltered;
  }, [savedSearch, savedStatusFilter, sortedViolations]);

  const violationStats = useMemo(() => {
    const total = violations.length;
    const pending = violations.filter((v) => v.status === 'pending').length;
    const approved = violations.filter((v) => v.status === 'approved').length;
    const converted = violations.filter((v) => isViolationConvertedToAdvance(v)).length;
    return { total, pending, approved, converted };
  }, [isViolationConvertedToAdvance, violations]);

  const toggleVSort = (field: ViolationSortFieldKey) => {
    if (vSortField === field) setVSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setVSortField(field);
      setVSortDir('asc');
    }
  };

  const handleReset = () => {
    setForm({ plate_number: '', selected_vehicle_id: null, violation_datetime: '', violation_date_only: '', amount: '', note: '', place: '', use_time: true });
    setResults(null); setNoVehicle(false); setAssigningEmployeeId(null); setSuggestions([]);
  };

  const dateDisplay = formatViolationFormDateDisplay(form);

  return {
    uid,
    perms,
    form,
    setForm,
    suggestions,
    setSuggestions,
    showSuggestions,
    setShowSuggestions,
    searching,
    results,
    setResults,
    noVehicle,
    setNoVehicle,
    assigningEmployeeId,
    setAssigningEmployeeId,
    suggRef,
    violations,
    violationsLoading,
    violationsError,
    refetchViolations,
    fetchViolations,
    editDialogOpen,
    setEditDialogOpen,
    editViolationId,
    setEditViolationId,
    editForm,
    setEditForm,
    editSaving,
    setEditSaving,
    deletingId,
    setDeletingId,
    deletingSearchDeductionId,
    setDeletingSearchDeductionId,
    convertingId,
    setConvertingId,
    activeTab,
    setActiveTab,
    vSortField,
    setVSortField,
    vSortDir,
    setVSortDir,
    savedSearch,
    setSavedSearch,
    savedStatusFilter,
    setSavedStatusFilter,
    isViolationConvertedToAdvance,
    selectVehicle,
    handleSearch,
    handleAssign,
    handleDeleteSearchResultRow,
    handleTransferSearchRowToSaved,
    openEditViolation,
    handleSaveEdit,
    handleDeleteViolation,
    handleDeleteViolations,
    handleConvertToAdvance,
    handlePaymentStatusChange,
    sortedViolations,
    filteredSortedViolations,
    violationStats,
    toggleVSort,
    handleReset,
    dateDisplay,
  };
}
