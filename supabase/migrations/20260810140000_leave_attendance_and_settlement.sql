-- ============================================================================
-- المرحلة 4: ربط الإجازات بالحضور، وتصفية المادة 111
-- ============================================================================
-- 1) اعتماد الإجازة يملأ الحضور تلقائياً، فتصير الإجازة مصدر الحقيقة بدل إدخال
--    يدوي منفصل يتعارض معها.
-- 2) دالة تصفية الرصيد عند انتهاء الخدمة (المادة 111).
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1) ملء الحضور من إجازة معتمدة
-- ---------------------------------------------------------------------------
/**
 * يكتب أيام الإجازة في جدول الحضور بحالة 'leave'.
 *
 * القاعدة متحفّظة عمداً: يُنشئ صفاً حيث لا يوجد، ويصحّح 'absent' إلى 'leave'
 * (غياب اتضح لاحقاً أنه إجازة معتمدة)، ولا يمس 'present' أو 'sick' أو 'late'
 * إطلاقاً. الكتابة فوق حضور مسجَّل تُتلف بيانات حقيقية أدخلها إنسان، والتعارض
 * بين «حاضر» و«إجازة معتمدة» يحتاج قراراً بشرياً لا استبدالاً صامتاً.
 *
 * يشمل أيام الأعياد المتخللة: هي لا تُخصم من الرصيد، لكن الموظف فيها غير
 * موجود على العمل فعلاً، وتركها فارغة يجعله يبدو متغيباً.
 *
 * `note` يحمل معرّف الطلب حتى يستطيع الإلغاء التراجع عمّا كتبه هذا الطلب
 * بالتحديد دون المساس بصفوف أدخلها أحد يدوياً في الفترة نفسها.
 *
 * الصفوف المُنشأة والصفوف المُصحَّحة من 'absent' تُوسم بوسمين مختلفين، لأن
 * التراجع عنهما مختلف: المُنشأ يُحذف، والمُصحَّح يعود 'absent'. لو حُذف الاثنان
 * لاختفى غياب مسجَّل مسبقاً؛ ولو أُعيد الاثنان إلى 'absent' لظهر الموظف متغيباً
 * في أيام مستقبلية لم يكن لها صف أصلاً.
 */
CREATE OR REPLACE FUNCTION public.apply_leave_to_attendance(p_request_id uuid)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_req       public.leave_requests%ROWTYPE;
  v_inserted  integer := 0;
  v_corrected integer := 0;
BEGIN
  SELECT * INTO v_req FROM public.leave_requests WHERE id = p_request_id;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- (1) الأيام التي لا صف لها: تُنشأ. DO NOTHING يضمن ألا يُمس أي صف قائم هنا.
  WITH days AS (
    SELECT generate_series(v_req.start_date, v_req.end_date, interval '1 day')::date AS d
  ),
  created AS (
    INSERT INTO public.attendance (employee_id, date, status, note)
    SELECT v_req.employee_id, days.d, 'leave'::public.attendance_status,
           format('إجازة معتمدة (%s)', p_request_id)
    FROM days
    ON CONFLICT (employee_id, date) DO NOTHING
    RETURNING 1
  )
  SELECT count(*) INTO v_inserted FROM created;

  -- (2) الأيام المسجَّلة غياباً: تُصحَّح إلى إجازة. 'present' و'sick' و'late'
  --     لا تُمس — تعارضها مع إجازة معتمدة يحتاج قراراً بشرياً لا استبدالاً صامتاً.
  WITH corrected AS (
    UPDATE public.attendance
    SET status = 'leave'::public.attendance_status,
        note   = format('إجازة معتمدة (%s) [كان غياباً]', p_request_id)
    WHERE employee_id = v_req.employee_id
      AND date BETWEEN v_req.start_date AND v_req.end_date
      AND status = 'absent'::public.attendance_status
    RETURNING 1
  )
  SELECT count(*) INTO v_corrected FROM corrected;

  RETURN v_inserted + v_corrected;
END;
$$;

/** يتراجع عمّا كتبه طلب بعينه: يحذف ما أنشأه ويعيد ما صحّحه إلى 'absent'. */
CREATE OR REPLACE FUNCTION public.revoke_leave_from_attendance(p_request_id uuid)
RETURNS integer
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_removed  integer := 0;
  v_restored integer := 0;
BEGIN
  WITH removed AS (
    DELETE FROM public.attendance
    WHERE note = format('إجازة معتمدة (%s)', p_request_id)
    RETURNING 1
  )
  SELECT count(*) INTO v_removed FROM removed;

  WITH restored AS (
    UPDATE public.attendance
    SET status = 'absent'::public.attendance_status,
        note   = NULL
    WHERE note = format('إجازة معتمدة (%s) [كان غياباً]', p_request_id)
    RETURNING 1
  )
  SELECT count(*) INTO v_restored FROM restored;

  RETURN v_removed + v_restored;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2) إعادة تعريف الاعتماد والإلغاء لتشمل الحضور
-- ---------------------------------------------------------------------------
-- نفس المعاملة الواحدة تحكم الآن ثلاثة آثار: حالة الطلب، وقيد الدفتر، وصفوف
-- الحضور. فشل أي منها يُرجع الثلاثة معاً.
CREATE OR REPLACE FUNCTION public.approve_leave_request(
  p_request_id uuid,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_req     public.leave_requests%ROWTYPE;
  v_affects boolean;
BEGIN
  IF NOT public.has_permission('leaves', 'approve') THEN
    RAISE EXCEPTION 'لا تملك صلاحية اعتماد الإجازات'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_req FROM public.leave_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب الإجازة غير موجود';
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'الطلب حالته «%» ولا يمكن اعتماده', v_req.status;
  END IF;

  SELECT affects_balance INTO v_affects
  FROM public.leave_types WHERE id = v_req.leave_type_id;

  UPDATE public.leave_requests
  SET status      = 'approved',
      reviewer_id = auth.uid(),
      review_note = p_note,
      reviewed_at = now(),
      updated_at  = now()
  WHERE id = p_request_id;

  IF COALESCE(v_affects, false) AND v_req.deducted_days > 0 THEN
    INSERT INTO public.leave_ledger
      (employee_id, entry_date, days, source, ref_id, note, created_by)
    VALUES (
      v_req.employee_id,
      v_req.start_date,
      -v_req.deducted_days,
      'request',
      p_request_id,
      format('إجازة معتمدة من %s إلى %s', v_req.start_date, v_req.end_date),
      auth.uid()
    );
  END IF;

  PERFORM public.apply_leave_to_attendance(p_request_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_leave_request(
  p_request_id uuid,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_req      public.leave_requests%ROWTYPE;
  v_deducted numeric(6,2);
BEGIN
  IF NOT public.has_permission('leaves', 'write') THEN
    RAISE EXCEPTION 'لا تملك صلاحية تعديل الإجازات'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_req FROM public.leave_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب الإجازة غير موجود';
  END IF;
  IF v_req.status NOT IN ('pending', 'approved') THEN
    RAISE EXCEPTION 'الطلب حالته «%» ولا يمكن إلغاؤه', v_req.status;
  END IF;

  UPDATE public.leave_requests
  SET status     = 'cancelled',
      updated_at = now()
  WHERE id = p_request_id;

  SELECT -days INTO v_deducted
  FROM public.leave_ledger
  WHERE ref_id = p_request_id AND source = 'request';

  IF v_deducted IS NOT NULL AND v_deducted <> 0 THEN
    INSERT INTO public.leave_ledger
      (employee_id, entry_date, days, source, ref_id, note, created_by)
    VALUES (
      v_req.employee_id,
      CURRENT_DATE,
      v_deducted,
      'adjustment',
      p_request_id,
      COALESCE(p_note, format('إعادة رصيد بعد إلغاء إجازة %s → %s', v_req.start_date, v_req.end_date)),
      auth.uid()
    );
  END IF;

  PERFORM public.revoke_leave_from_attendance(p_request_id);
END;
$$;

-- ---------------------------------------------------------------------------
-- 3) تصفية الرصيد عند انتهاء الخدمة — المادة 111
-- ---------------------------------------------------------------------------
/**
 * يصفّي رصيد موظف بقيد `encashment` يصفّر الرصيد، ويعيد المبلغ المستحق.
 *
 * المبلغ = الرصيد × الأجر اليومي، والأجر اليومي = آخر راتب شهري ÷ 30 (المادة 111).
 * الأجر اليومي يُمرَّر من المستدعي لا يُقرأ من `employees.base_salary` مباشرة،
 * لأن أصحاب الأجر المتغير (المناديب بالقطعة) لا يمثّل راتبهم الأساسي أجرهم
 * الفعلي، وأساس احتسابهم قرار إداري لا استنتاج.
 *
 * الرصيد السالب يُصفَّى أيضاً ويعيد مبلغاً سالباً: إجازة أُخذت سلفاً دَين حقيقي
 * تجري مقاصته في التصفية، وتجاهله يعني تنازلاً غير مقصود عنه.
 */
CREATE OR REPLACE FUNCTION public.settle_leave_balance(
  p_employee_id uuid,
  p_daily_wage  numeric,
  p_note        text DEFAULT NULL
)
RETURNS numeric
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_balance numeric(6,2);
BEGIN
  IF NOT public.has_permission('leaves', 'approve') THEN
    RAISE EXCEPTION 'لا تملك صلاحية تصفية أرصدة الإجازات'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_daily_wage IS NULL OR p_daily_wage < 0 THEN
    RAISE EXCEPTION 'الأجر اليومي غير صالح';
  END IF;

  SELECT COALESCE(SUM(days), 0) INTO v_balance
  FROM public.leave_ledger WHERE employee_id = p_employee_id;

  -- رصيد صفر يعني لا شيء لتصفيته. رفض النداء هنا هو ما يمنع تصفية مكررة:
  -- بعد أول تصفية يصير الرصيد صفراً، فالنداء الثاني يفشل بدل أن يقيّد مبلغاً
  -- ثانياً. ويظل إعادة التوظيف ممكنة لاحقاً لأن الاستحقاق الجديد يرفع الرصيد.
  IF v_balance = 0 THEN
    RAISE EXCEPTION 'الرصيد صفر — لا يوجد ما يُصفَّى';
  END IF;

  INSERT INTO public.leave_ledger
    (employee_id, entry_date, days, source, note, created_by)
  VALUES (
    p_employee_id,
    CURRENT_DATE,
    -v_balance,
    'encashment',
    COALESCE(
      p_note,
      format('تصفية المادة 111: %s يوم × %s ر.س', v_balance, p_daily_wage)
    ),
    auth.uid()
  );

  RETURN round(v_balance * p_daily_wage, 2);
END;
$$;

REVOKE ALL ON FUNCTION public.apply_leave_to_attendance(uuid)          FROM public;
REVOKE ALL ON FUNCTION public.revoke_leave_from_attendance(uuid)       FROM public;
REVOKE ALL ON FUNCTION public.settle_leave_balance(uuid, numeric, text) FROM public;

GRANT EXECUTE ON FUNCTION public.settle_leave_balance(uuid, numeric, text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
