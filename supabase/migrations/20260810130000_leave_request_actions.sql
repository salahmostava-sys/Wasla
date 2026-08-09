-- ============================================================================
-- إجراءات طلبات الإجازة: الاعتماد والرفض والإلغاء
-- ============================================================================
-- اعتماد الطلب عمليتان لا واحدة: تغيير حالة الطلب، وقيد الخصم في الدفتر.
-- تنفيذهما من المتصفح كنداءين منفصلين يترك ثغرة حقيقية — انقطاع الشبكة بين
-- النداءين يُنتج طلباً «معتمداً» بلا خصم، فيظهر للموظف رصيد لم يعد يملكه ولا
-- شيء في النظام يشير إلى الخلل. لذلك كل إجراء هنا دالة واحدة تعمل في معاملة
-- واحدة: إما أن يتم الاثنان أو لا شيء.
--
-- الدوال SECURITY INVOKER (الافتراضي) عمداً، فتظل RLS سارية على المنفِّذ ولا
-- تصير الدالة طريقاً جانبياً يلتف حول الصلاحيات.
-- ============================================================================

BEGIN;

-- قيد خصم واحد لكل طلب. لو تكرر نداء الاعتماد لأي سبب (ضغطتان، إعادة محاولة
-- بعد انقطاع) يرفضه هذا الفهرس بدل أن يُخصم الرصيد مرتين.
CREATE UNIQUE INDEX leave_ledger_request_unique
  ON public.leave_ledger (ref_id) WHERE source = 'request';

-- ---------------------------------------------------------------------------
-- الاعتماد
-- ---------------------------------------------------------------------------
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

  -- FOR UPDATE يقفل الصف: مراجعان يضغطان الاعتماد في اللحظة نفسها يُسلسَلان،
  -- فيجد الثاني الحالة قد تغيّرت ويفشل بدل أن يقيّد خصماً ثانياً.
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

  -- الإجازة السنوية وحدها تُخصم. المرضية والاضطرارية وبدون أجر لها أحكامها
  -- ولا تمس رصيد المادة 109، فلا يُقيَّد لها شيء في الدفتر.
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
END;
$$;

-- ---------------------------------------------------------------------------
-- الرفض
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reject_leave_request(
  p_request_id uuid,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_status text;
BEGIN
  IF NOT public.has_permission('leaves', 'approve') THEN
    RAISE EXCEPTION 'لا تملك صلاحية اعتماد الإجازات'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT status INTO v_status FROM public.leave_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'طلب الإجازة غير موجود';
  END IF;
  IF v_status <> 'pending' THEN
    RAISE EXCEPTION 'الطلب حالته «%» ولا يمكن رفضه', v_status;
  END IF;

  -- الرفض لا يمس الدفتر إطلاقاً: الطلب المعلّق كان محجوزاً في الـ VIEW فقط،
  -- ولم يُقيَّد له خصم بعد. تحرير الحجز يحدث تلقائياً بخروجه من حالة pending.
  UPDATE public.leave_requests
  SET status      = 'rejected',
      reviewer_id = auth.uid(),
      review_note = p_note,
      reviewed_at = now(),
      updated_at  = now()
  WHERE id = p_request_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- الإلغاء
-- ---------------------------------------------------------------------------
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

  -- إلغاء طلب سبق اعتماده يجب أن يعيد الأيام. الدفتر append-only، فالإعادة قيد
  -- موجب مقابل لا حذف للقيد الأصلي — يبقى الخصم والإعادة ظاهرين معاً في الكشف،
  -- وهو ما يريده المراجع بالضبط بدل أن تختفي الحركة كأنها لم تحدث.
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
END;
$$;

REVOKE ALL ON FUNCTION public.approve_leave_request(uuid, text) FROM public;
REVOKE ALL ON FUNCTION public.reject_leave_request(uuid, text)  FROM public;
REVOKE ALL ON FUNCTION public.cancel_leave_request(uuid, text)  FROM public;

GRANT EXECUTE ON FUNCTION public.approve_leave_request(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reject_leave_request(uuid, text)  TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_leave_request(uuid, text)  TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
