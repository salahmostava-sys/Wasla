WITH app_schemas AS (
  SELECT unnest(ARRAY['public', 'private', 'app_archive']) AS schema_name
)
SELECT jsonb_build_object(
  'schemas', COALESCE((
    SELECT jsonb_agg(n.nspname ORDER BY n.nspname)
    FROM pg_namespace n
    JOIN app_schemas s ON s.schema_name = n.nspname
  ), '[]'::jsonb),
  'observed_schemas', COALESCE((
    SELECT jsonb_agg(to_jsonb(schema_row) ORDER BY schema_row.schema_name)
    FROM (
      SELECT n.nspname AS schema_name, extension.extname AS extension_name
      FROM pg_namespace n
      LEFT JOIN pg_extension extension ON extension.extnamespace = n.oid
      WHERE n.nspname <> 'information_schema'
        AND n.nspname NOT LIKE 'pg_%'
    ) AS schema_row
  ), '[]'::jsonb),
  'relations', COALESCE((
    SELECT jsonb_agg(to_jsonb(relation_row) ORDER BY relation_row.schema_name, relation_row.relation_name)
    FROM (
      SELECT
        n.nspname AS schema_name,
        c.relname AS relation_name,
        c.relkind AS relation_kind,
        c.relrowsecurity AS row_security,
        c.relforcerowsecurity AS force_row_security
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN app_schemas s ON s.schema_name = n.nspname
      WHERE c.relkind IN ('r', 'p', 'v', 'm', 'S')
    ) AS relation_row
  ), '[]'::jsonb),
  'columns', COALESCE((
    SELECT jsonb_agg(to_jsonb(column_row) ORDER BY column_row.schema_name, column_row.relation_name, column_row.ordinal_position)
    FROM (
      SELECT
        n.nspname AS schema_name,
        c.relname AS relation_name,
        a.attnum AS ordinal_position,
        a.attname AS column_name,
        format_type(a.atttypid, a.atttypmod) AS data_type,
        a.attnotnull AS not_null,
        CASE
          WHEN a.attcollation = 0 THEN NULL
          ELSE format('%I.%I', collation_namespace.nspname, collation_catalog.collname)
        END AS collation,
        pg_get_expr(d.adbin, d.adrelid) AS default_expression,
        a.attgenerated AS generated_kind,
        a.attidentity AS identity_kind
      FROM pg_attribute a
      JOIN pg_class c ON c.oid = a.attrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN app_schemas s ON s.schema_name = n.nspname
      LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
      LEFT JOIN pg_collation collation_catalog ON collation_catalog.oid = a.attcollation
      LEFT JOIN pg_namespace collation_namespace
        ON collation_namespace.oid = collation_catalog.collnamespace
      WHERE c.relkind IN ('r', 'p', 'v', 'm')
        AND a.attnum > 0
        AND NOT a.attisdropped
    ) AS column_row
  ), '[]'::jsonb),
  'constraints', COALESCE((
    SELECT jsonb_agg(to_jsonb(constraint_row) ORDER BY constraint_row.schema_name, constraint_row.relation_name, constraint_row.constraint_name)
    FROM (
      SELECT
        n.nspname AS schema_name,
        c.relname AS relation_name,
        con.conname AS constraint_name,
        con.contype AS constraint_type,
        con.condeferrable AS deferrable,
        con.condeferred AS initially_deferred,
        con.convalidated AS validated,
        con.connoinherit AS no_inherit,
        pg_get_constraintdef(con.oid, true) AS definition
      FROM pg_constraint con
      JOIN pg_class c ON c.oid = con.conrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN app_schemas s ON s.schema_name = n.nspname
    ) AS constraint_row
  ), '[]'::jsonb),
  'indexes', COALESCE((
    SELECT jsonb_agg(to_jsonb(index_row) ORDER BY index_row.schema_name, index_row.index_name)
    FROM (
      SELECT
        n.nspname AS schema_name,
        i.relname AS index_name,
        t.relname AS relation_name,
        x.indisunique AS indisunique,
        am.amname AS access_method,
        ARRAY(
          SELECT pg_get_indexdef(i.oid, index_attribute.position::integer, true)
          FROM generate_series(1, x.indnkeyatts) AS index_attribute(position)
          ORDER BY index_attribute.position
        ) AS key_expressions,
        ARRAY(
          SELECT pg_get_indexdef(i.oid, include_attribute.position::integer, true)
          FROM generate_series(x.indnkeyatts + 1, x.indnatts) AS include_attribute(position)
          ORDER BY include_attribute.position
        ) AS include_expressions,
        pg_get_expr(x.indpred, x.indrelid, true) AS predicate,
        ARRAY(
          SELECT format('%I.%I', operator_namespace.nspname, operator_class.opcname)
          FROM unnest(x.indclass) WITH ORDINALITY AS index_class(operator_class_oid, position)
          JOIN pg_opclass operator_class ON operator_class.oid = index_class.operator_class_oid
          JOIN pg_namespace operator_namespace ON operator_namespace.oid = operator_class.opcnamespace
          WHERE index_class.position <= x.indnkeyatts
          ORDER BY index_class.position
        ) AS operator_classes,
        ARRAY(
          SELECT CASE
            WHEN index_collation.collation_oid = 0 THEN NULL
            ELSE format('%I.%I', index_collation_namespace.nspname, index_collation_catalog.collname)
          END
          FROM unnest(x.indcollation) WITH ORDINALITY AS index_collation(collation_oid, position)
          LEFT JOIN pg_collation index_collation_catalog
            ON index_collation_catalog.oid = index_collation.collation_oid
          LEFT JOIN pg_namespace index_collation_namespace
            ON index_collation_namespace.oid = index_collation_catalog.collnamespace
          WHERE index_collation.position <= x.indnkeyatts
          ORDER BY index_collation.position
        ) AS collations,
        pg_get_indexdef(i.oid) AS definition
      FROM pg_index x
      JOIN pg_class i ON i.oid = x.indexrelid
      JOIN pg_class t ON t.oid = x.indrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      JOIN app_schemas s ON s.schema_name = n.nspname
      JOIN pg_am am ON am.oid = i.relam
    ) AS index_row
  ), '[]'::jsonb),
  'routines', COALESCE((
    SELECT jsonb_agg(to_jsonb(routine_row) ORDER BY routine_row.schema_name, routine_row.identity)
    FROM (
      SELECT
        n.nspname AS schema_name,
        p.oid::regprocedure::text AS identity,
        p.prokind AS routine_kind,
        p.prosecdef AS security_definer,
        p.provolatile AS volatility,
        p.proconfig AS config,
        owner_role.rolname AS owner,
        language_catalog.lanname AS language_name,
        p.proisstrict AS strict,
        p.proparallel AS parallel,
        p.proleakproof AS leakproof,
        pg_get_function_arguments(p.oid) AS arguments,
        pg_get_function_result(p.oid) AS return_type,
        p.prosrc AS routine_body,
        COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'grantor', grantor_role.rolname,
              'grantee', CASE
                WHEN routine_acl.grantee = 0 THEN 'PUBLIC'
                ELSE grantee_role.rolname
              END,
              'privilege', routine_acl.privilege_type,
              'grantable', routine_acl.is_grantable
            )
            ORDER BY
              CASE WHEN routine_acl.grantee = 0 THEN 'PUBLIC' ELSE grantee_role.rolname END,
              routine_acl.privilege_type,
              grantor_role.rolname
          )
          FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) AS routine_acl
          LEFT JOIN pg_roles grantor_role ON grantor_role.oid = routine_acl.grantor
          LEFT JOIN pg_roles grantee_role ON grantee_role.oid = routine_acl.grantee
        ), '[]'::jsonb) AS execute_acl
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      JOIN app_schemas s ON s.schema_name = n.nspname
      JOIN pg_roles owner_role ON owner_role.oid = p.proowner
      JOIN pg_language language_catalog ON language_catalog.oid = p.prolang
      WHERE p.prokind IN ('f', 'p')
    ) AS routine_row
  ), '[]'::jsonb),
  'views', COALESCE((
    SELECT jsonb_agg(to_jsonb(view_row) ORDER BY view_row.schema_name, view_row.view_name)
    FROM (
      SELECT
        n.nspname AS schema_name,
        c.relname AS view_name,
        c.relkind AS view_kind,
        pg_get_viewdef(c.oid, true) AS definition,
        c.reloptions AS options
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN app_schemas s ON s.schema_name = n.nspname
      WHERE c.relkind IN ('v', 'm')
    ) AS view_row
  ), '[]'::jsonb),
  'triggers', COALESCE((
    SELECT jsonb_agg(to_jsonb(trigger_row) ORDER BY trigger_row.schema_name, trigger_row.relation_name, trigger_row.trigger_name)
    FROM (
      SELECT
        n.nspname AS schema_name,
        c.relname AS relation_name,
        t.tgname AS trigger_name,
        pg_get_triggerdef(t.oid, true) AS definition
      FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname IN ('public', 'private', 'app_archive', 'auth', 'storage')
        AND NOT t.tgisinternal
    ) AS trigger_row
  ), '[]'::jsonb),
  'policies', COALESCE((
    SELECT jsonb_agg(to_jsonb(policy_row) ORDER BY policy_row.schema_name, policy_row.relation_name, policy_row.policy_name)
    FROM (
      SELECT
        policy_view.schemaname AS schema_name,
        policy_view.tablename AS relation_name,
        policy_view.policyname AS policy_name,
        policy_view.permissive,
        policy_view.roles,
        policy_view.cmd AS command,
        policy_view.qual AS using_expression,
        policy_view.with_check AS check_expression,
        pg_get_expr(policy_catalog.polqual, policy_catalog.polrelid, true)
          AS using_expression_canonical,
        pg_get_expr(policy_catalog.polwithcheck, policy_catalog.polrelid, true)
          AS check_expression_canonical,
        COALESCE((
          SELECT jsonb_agg(
            DISTINCT format(
              '%I.%I(%s)',
              referenced_namespace.nspname,
              referenced_routine.proname,
              pg_get_function_identity_arguments(referenced_routine.oid)
            )
            ORDER BY format(
              '%I.%I(%s)',
              referenced_namespace.nspname,
              referenced_routine.proname,
              pg_get_function_identity_arguments(referenced_routine.oid)
            )
          )
          FROM pg_depend policy_dependency
          JOIN pg_proc referenced_routine
            ON referenced_routine.oid = policy_dependency.refobjid
          JOIN pg_namespace referenced_namespace
            ON referenced_namespace.oid = referenced_routine.pronamespace
          WHERE policy_dependency.classid = 'pg_policy'::regclass
            AND policy_dependency.objid = policy_catalog.oid
            AND policy_dependency.refclassid = 'pg_proc'::regclass
        ), '[]'::jsonb) AS referenced_functions
      FROM pg_policies policy_view
      JOIN pg_namespace n ON n.nspname = policy_view.schemaname
      JOIN pg_class c ON c.relnamespace = n.oid AND c.relname = policy_view.tablename
      JOIN pg_policy policy_catalog
        ON policy_catalog.polrelid = c.oid
       AND policy_catalog.polname = policy_view.policyname
      WHERE policy_view.schemaname IN ('public', 'private', 'app_archive', 'auth', 'storage')
    ) AS policy_row
  ), '[]'::jsonb),
  'grants', COALESCE((
    SELECT jsonb_agg(to_jsonb(grant_row) ORDER BY grant_row.schema_name, grant_row.relation_name, grant_row.grantee, grant_row.privilege_type)
    FROM (
      SELECT table_schema AS schema_name, table_name AS relation_name, grantee, privilege_type
      FROM information_schema.role_table_grants
      WHERE table_schema IN ('public', 'private', 'app_archive')
    ) AS grant_row
  ), '[]'::jsonb),
  'enums', COALESCE((
    SELECT jsonb_agg(to_jsonb(enum_row) ORDER BY enum_row.schema_name, enum_row.type_name, enum_row.sort_order)
    FROM (
      SELECT
        n.nspname AS schema_name,
        t.typname AS type_name,
        e.enumsortorder AS sort_order,
        e.enumlabel AS label
      FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      JOIN pg_namespace n ON n.oid = t.typnamespace
      JOIN app_schemas s ON s.schema_name = n.nspname
    ) AS enum_row
  ), '[]'::jsonb),
  'publication_tables', COALESCE((
    SELECT jsonb_agg(to_jsonb(publication_row) ORDER BY publication_row.publication_name, publication_row.schema_name, publication_row.relation_name)
    FROM (
      SELECT pubname AS publication_name, schemaname AS schema_name, tablename AS relation_name
      FROM pg_publication_tables
      WHERE schemaname IN ('public', 'private', 'app_archive')
    ) AS publication_row
  ), '[]'::jsonb)
) AS catalog;
