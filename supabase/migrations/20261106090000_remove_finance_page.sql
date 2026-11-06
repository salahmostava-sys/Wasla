-- Remove the Expenses & Revenue page (/finance) and its Treasury tabs.
--
-- The page was the only reader and writer of finance_transactions and the three
-- treasury_* tables, and the only caller of carry_over_finance_expenses(). The
-- frontend module, its services and the Telegram /finance command are removed
-- in the same change, so nothing reads these objects any more.
--
-- DESTRUCTIVE: the tables are dropped with their rows (Production on
-- 2026-11-06: finance_transactions 51, treasury_accounts 6, treasury_categories
-- 9, treasury_transactions 0). Take the deploy backup before applying.
--
-- The 'finance' / 'treasury' permission keys go with the page. Two gates outside
-- the page still checked the 'finance' key and are re-pointed first:
--   * locked_months is the Orders month lock. Its UI shows lock and unlock to
--     users with orders edit, so every write now checks orders edit and the
--     read checks orders view (it was finance OR orders).
--   * the advance-attachments bucket accepted advances OR finance; it now
--     checks advances alone, matching the Advances page that uploads them.
-- The 'finance' app_role (the payroll role) is unrelated and stays.
BEGIN;

ALTER POLICY unified_select_policy ON public.locked_months TO authenticated
  USING ((SELECT private.is_active_user(auth.uid())) AND (SELECT private.has_permission('orders', 'view')));
ALTER POLICY unified_insert_policy ON public.locked_months TO authenticated
  WITH CHECK ((SELECT private.is_active_user(auth.uid())) AND (SELECT private.has_permission('orders', 'edit')));
ALTER POLICY unified_update_policy ON public.locked_months TO authenticated
  USING ((SELECT private.is_active_user(auth.uid())) AND (SELECT private.has_permission('orders', 'edit')))
  WITH CHECK ((SELECT private.is_active_user(auth.uid())) AND (SELECT private.has_permission('orders', 'edit')));
ALTER POLICY unified_delete_policy ON public.locked_months TO authenticated
  USING ((SELECT private.is_active_user(auth.uid())) AND (SELECT private.has_permission('orders', 'edit')));

ALTER POLICY "Authenticated users can view advance attachments" ON storage.objects
  USING (bucket_id = 'advance-attachments' AND (SELECT private.has_permission('advances', 'view')));
ALTER POLICY "Authenticated users can upload advance attachments" ON storage.objects
  WITH CHECK (bucket_id = 'advance-attachments' AND (SELECT private.has_permission('advances', 'write')));
ALTER POLICY "Authenticated users can update their advance attachments" ON storage.objects
  USING (bucket_id = 'advance-attachments' AND (SELECT private.has_permission('advances', 'write')))
  WITH CHECK (bucket_id = 'advance-attachments' AND (SELECT private.has_permission('advances', 'write')));
ALTER POLICY "Authenticated users can delete advance attachments" ON storage.objects
  USING (bucket_id = 'advance-attachments' AND (SELECT private.has_permission('advances', 'delete')));

DROP FUNCTION public.carry_over_finance_expenses(text, text);

-- treasury_transactions references the other two treasury tables, so it goes first.
-- Policies, indexes and the updated_at / audit triggers drop with their tables.
DROP TABLE public.treasury_transactions;
DROP TABLE public.treasury_categories;
DROP TABLE public.treasury_accounts;
DROP TABLE public.finance_transactions;

DELETE FROM public.user_permissions WHERE permission_key IN ('finance', 'treasury');
DELETE FROM private.role_permission_templates WHERE permission_key IN ('finance', 'treasury');

COMMIT;
