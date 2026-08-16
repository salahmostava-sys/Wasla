-- Invoice deletion — the delete half of create_maintenance_invoice_with_items.
--
-- Until now no invoice delete existed anywhere: the archive UI is read-only, the
-- service layer has no delete call, and there is no RPC. Users who wanted an invoice
-- gone deleted the spare parts it produced instead, which removes nothing from
-- maintenance_invoices and — because maintenance_invoice_items.spare_part_id is
-- ON DELETE SET NULL — leaves every line item intact. The invoice then reappears
-- complete on every load, because it was never deleted. That is the ghost record.
--
-- This has to be a function rather than statements issued from the client, because
-- the delete spans three tables and is blocked in both directions:
--
--   spare_parts.invoice_id -> maintenance_invoices(id) ON DELETE RESTRICT
--       the invoice cannot go while its parts exist, and
--   require_invoice_for_new_spare_part (BEFORE INSERT OR UPDATE OF invoice_id)
--       forbids unlinking them instead (OLD.invoice_id NOT NULL -> NEW NULL raises).
--
-- So the parts must be deleted first. Split across two client round trips that is not
-- atomic: if the parts delete commits and the invoice delete then fails, the result is
-- worse than the bug it fixes — inventory destroyed, ghost invoice still listed. One
-- transaction removes that failure mode entirely.
--
-- maintenance_invoice_items is deliberately NOT deleted here. Its FK to
-- maintenance_invoices is ON DELETE CASCADE (20260812003000, and canonically
-- supabase/baseline/004_fleet.sql:145), and referential actions run as the table owner
-- and bypass RLS, so the cascade both fires and is permitted. Restating it as an
-- explicit DELETE would duplicate schema behaviour for no reason: the table has no
-- DELETE policy at all (only SELECT and INSERT), so RLS denies every row for that
-- command — a direct DELETE would compile and grant-check fine but remove nothing.
-- The FK CASCADE is the only path that actually clears these rows.
--
-- SECURITY INVOKER, verified against the live catalog rather than assumed. Every
-- statement is reachable under the policies already in force:
--
--   SELECT maintenance_invoices  TWO permissive policies apply, and permissive policies
--                                are OR'd, so this passes on EITHER:
--                                  "Active users can view maintenance_invoices" (SELECT)
--                                    is_active_user AND has_permission('maintenance','view')
--                                  "Admin/operations can manage maintenance_invoices" (ALL,
--                                  which covers SELECT as well as DELETE)
--                                    is_active_user AND (has_role admin OR has_role operations)
--                                So invoice visibility is role-based OR permission-based —
--                                an admin sees the invoice even with maintenance view
--                                explicitly denied (confirmed behaviourally).
--   SELECT maintenance_parts     unified_select_policy ONLY — no role-based sibling:
--                                  is_active_user AND has_permission('maintenance','view')
--   DELETE spare_parts           unified_delete_policy
--                                  is_active_user AND (has_role admin OR has_role operations)
--   DELETE maintenance_invoices  the ALL policy above (the other one is SELECT-only)
--                                  is_active_user AND (has_role admin OR has_role operations)
--
-- Note that has_permission() itself falls back to a per-role default template when the
-- user has no explicit user_permissions row, and every role template except 'hr' grants
-- maintenance view — so the permission-based branch is satisfied by default for most
-- callers, and only an explicit can_view = false override removes it.
--
-- Both DELETEs demand the same admin/operations role, so an authorized caller completes
-- and an unauthorized one cannot. No DEFINER escalation is required to make this work,
-- and introducing one would hand invoice deletion to every authenticated role.
--
-- The row-count assertion after the invoice delete is not defensive noise. RLS filters
-- a DELETE to zero rows *silently* — no error is raised — so a caller holding
-- 'maintenance view' but not the admin/operations role would otherwise sail through
-- this function, get a success, and leave the invoice in place: the original bug,
-- re-created behind a button that claims it worked.

BEGIN;

CREATE OR REPLACE FUNCTION public.delete_maintenance_invoice(p_invoice_id UUID)
RETURNS TABLE (attachment_url TEXT)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public' /* NOSONAR */
AS $$
DECLARE
  v_attachment_url TEXT;
  v_consumed_count INTEGER;
  v_deleted_invoices INTEGER;
BEGIN
  IF p_invoice_id IS NULL THEN
    RAISE EXCEPTION 'معرف الفاتورة مطلوب' USING ERRCODE = 'WS001';
  END IF;

  SELECT invoice.attachment_url
  INTO v_attachment_url
  FROM public.maintenance_invoices AS invoice
  WHERE invoice.id = p_invoice_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'الفاتورة غير موجودة' USING ERRCODE = 'WS001';
  END IF;

  -- Lock this invoice's parts before testing whether any were consumed. A concurrent
  -- INSERT INTO maintenance_parts takes FOR KEY SHARE on the spare_parts row it
  -- references, which conflicts with FOR UPDATE — so holding this lock is what stops a
  -- part being consumed in the window between the guard below and the delete.
  PERFORM 1
  FROM public.spare_parts AS part
  WHERE part.invoice_id = p_invoice_id
  FOR UPDATE;

  SELECT count(*)
  INTO v_consumed_count
  FROM public.maintenance_parts AS consumed
  JOIN public.spare_parts AS part ON part.id = consumed.part_id
  WHERE part.invoice_id = p_invoice_id;

  IF v_consumed_count > 0 THEN
    -- Approved business rule: an invoice whose parts have entered maintenance history
    -- is a financial record, not a mistyped entry. Stock on hand alone never blocks.
    RAISE EXCEPTION 'لا يمكن حذف الفاتورة لأن بعض أصنافها مستخدمة في سجلات الصيانة'
      USING ERRCODE = 'WS002';
  END IF;

  DELETE FROM public.spare_parts AS part
  WHERE part.invoice_id = p_invoice_id;

  DELETE FROM public.maintenance_invoices AS invoice
  WHERE invoice.id = p_invoice_id;

  GET DIAGNOSTICS v_deleted_invoices = ROW_COUNT;
  IF v_deleted_invoices <> 1 THEN
    -- Reached only when RLS filtered the row out. Raising rolls back the spare-parts
    -- delete too, so a caller without the role changes nothing at all.
    RAISE EXCEPTION 'لا تملك صلاحية حذف الفواتير' USING ERRCODE = 'WS003';
  END IF;

  -- Returned so the caller can drop the stored file only after this transaction has
  -- committed. Storage is not transactional; deleting the object first would leave the
  -- attachment gone for an invoice that still exists if this rolled back.
  attachment_url := v_attachment_url;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_maintenance_invoice(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_maintenance_invoice(UUID) TO authenticated;

COMMENT ON FUNCTION public.delete_maintenance_invoice(UUID) IS
  'Transactionally deletes a maintenance invoice with the spare parts it created; maintenance_invoice_items go by FK cascade. Refuses (WS002) when any of those parts is referenced by maintenance_parts. Returns attachment_url for post-commit storage cleanup. SECURITY INVOKER: requires maintenance view plus the admin/operations role, enforced by existing RLS.';

COMMIT;
