from pathlib import Path
import re
import sys

repo=Path(sys.argv[1]).resolve()
out=Path(sys.argv[2]).resolve()
baseline=(repo/'supabase/baseline/006_functions_triggers_views.sql').read_text(encoding='utf-8-sig')
super_source=(repo/'supabase/migrations/20260813150000_profiles_super_admin.sql').read_text(encoding='utf-8-sig')
payroll=(repo/'supabase/migrations/20260828225307_p0_payroll_authority_permissions.sql').read_text(encoding='utf-8-sig')
precedence=(repo/'supabase/migrations/20260813140000_effective_permission_precedence.sql').read_text(encoding='utf-8-sig')
delegate=(repo/'supabase/migrations/20260710010000_allow_settings_delegate_permission_management.sql').read_text(encoding='utf-8-sig')
single=(repo/'supabase/migrations/20260327120000_finalize_remove_company_id_single_org.sql').read_text(encoding='utf-8-sig')
def function(function_source,name,first=False,rename=None):
    pattern=r'CREATE(?: OR REPLACE)? FUNCTION '+re.escape(name)+r'\s*\([^;]*?AS\s+(\$\w*\$).*?\1;'
    found=list(re.finditer(pattern,function_source,re.S))
    if not found: raise ValueError(name)
    function_sql=found[0 if first else -1].group()
    if rename: function_sql=function_sql.replace(name,rename,1)
    return function_sql+'\n'

sql='''CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth; CREATE SCHEMA private;
GRANT USAGE ON SCHEMA public,auth,private TO authenticated,service_role;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text);
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE auth.refresh_tokens(user_id text,session_id uuid REFERENCES auth.sessions ON DELETE CASCADE,token text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub'$$;
'''.replace("::jsonb->>'sub'", "::jsonb->>'sub'")
# Explicit cast matches auth.uid's UUID contract.
sql=sql.replace("SELECT nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub'", "SELECT (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid")
sql+="CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb)$$;\n"
sql+="CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$SELECT auth.jwt()->>'role'$$;\n"
sql+="CREATE TYPE public.app_role AS ENUM ('admin','hr','finance','operations','viewer');\n"
sql+=(repo/'supabase/baseline/002_auth_permissions.sql').read_text(encoding='utf-8-sig')
sql+='''ALTER TABLE public.profiles ADD COLUMN is_super_admin boolean NOT NULL DEFAULT false;
ALTER TABLE public.user_permissions ADD COLUMN can_pay boolean NOT NULL DEFAULT false;
CREATE TABLE private.role_permission_templates(role public.app_role,permission_key text,can_view boolean,can_edit boolean,can_delete boolean,can_approve boolean,can_pay boolean);
CREATE TABLE public.employees(id uuid PRIMARY KEY);
CREATE TABLE public.apps(id uuid PRIMARY KEY);
CREATE TABLE public.order_import_batches(id uuid PRIMARY KEY);
'''
for path,table in [('003_operations.sql','daily_orders'),('005_finance_payroll.sql','locked_months')]:
    text=(repo/'supabase/baseline'/path).read_text(encoding='utf-8-sig')
    sql+=re.search(r'CREATE TABLE IF NOT EXISTS public\.'+table+r'\s*\(.*?^\);',text,re.S|re.M).group()+'\n'
    sql+=f'ALTER TABLE public.{table} ENABLE ROW LEVEL SECURITY;\n'
sql+=function(baseline,'public.is_active_user',first=True,rename='private.is_active_user')
sql+=function(baseline,'public.is_active_user')
sql+=function(baseline,'public.is_internal_user',first=True,rename='private.is_internal_user')
sql+=function(baseline,'public.is_internal_user')
sql+=function(single,'public.employee_in_my_company',rename='private.employee_in_my_company')
sql+=function(baseline,'public.employee_in_my_company')
sql+=function(baseline,'public._permission_resource_key')
sql+=function(super_source,'private.is_super_admin')
sql+=function(super_source,'public.is_super_admin')
sql+=function(payroll,'private.role_default_permission')
sql+=function(payroll,'private.has_permission')
sql+='''CREATE FUNCTION public.has_permission(p_resource text,p_action text) RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,public,private AS $$SELECT private.has_permission(p_resource,p_action)$$;
'''
sql+=function(super_source,'private.has_settings_management_access')
sql+=function(super_source,'public.has_settings_management_access')
sql+=function(super_source,'private.guard_profiles_super_admin')
sql+='CREATE TRIGGER guard_profiles_super_admin_trigger BEFORE INSERT OR UPDATE OR DELETE ON public.profiles FOR EACH ROW EXECUTE FUNCTION private.guard_profiles_super_admin();\n'
for source,tables in [(super_source,['profiles']),(delegate,['user_permissions']),(precedence,['daily_orders','locked_months'])]:
    for m in re.finditer(r'CREATE POLICY\s+.*?;',source,re.S):
        if any(re.search(r'ON public\."?'+table+r'"?\s',m.group()) for table in tables): sql+=m.group()+'\n'
sql+='''GRANT SELECT,INSERT,UPDATE,DELETE ON public.profiles,public.user_permissions,public.daily_orders,public.locked_months TO authenticated,service_role;
GRANT SELECT ON auth.sessions,auth.refresh_tokens TO service_role;
GRANT SELECT ON public.user_roles,public.employees TO authenticated;
CREATE POLICY own_role ON public.user_roles FOR SELECT USING(auth.uid()=user_id);
CREATE TABLE public.test_results(label text,ok boolean);
CREATE FUNCTION public.test_check(p_ok boolean,p_label text) RETURNS void LANGUAGE sql SECURITY DEFINER AS $$INSERT INTO public.test_results VALUES(p_label,coalesce(p_ok,false))$$;
'''
(out/'fixture.sql').write_text(sql,encoding='utf-8')
print('Prepared minimized source fixture; actual auth provider and deployed catalog are outside its claim.')
