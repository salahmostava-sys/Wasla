import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MIGRATIONS_DIR = path.join(REPO_ROOT, 'supabase', 'migrations');
const MATRIX_PATH = path.join(
  REPO_ROOT,
  'supabase',
  'tests',
  'fixtures',
  'intended-table-acl-20260829151100.json',
);
const UNSAFE_PRIVILEGES = new Set(['TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN']);
const ALLOWED_PRIVILEGES = new Set(['SELECT', 'INSERT', 'UPDATE', 'DELETE']);

function remediationMigration() {
  const filenames = readdirSync(MIGRATIONS_DIR)
    .filter((filename) => /^\d{14}_harden_production_table_privileges\.sql$/u.test(filename));
  assert.equal(filenames.length, 1, 'exactly one ACL remediation migration is required');
  const filename = filenames[0];
  assert.ok(filename.slice(0, 14) > '20260829151100', 'migration must be after Production');
  return {
    filename,
    sql: readFileSync(path.join(MIGRATIONS_DIR, filename), 'utf8'),
  };
}

function appsAclMigration() {
  const filenames = readdirSync(MIGRATIONS_DIR)
    .filter((filename) => /^\d{14}_fix_service_role_apps_acl\.sql$/u.test(filename));
  assert.equal(filenames.length, 1, 'exactly one apps ACL migration is required');
  const filename = filenames[0];
  assert.ok(filename.slice(0, 14) > '20260903113612', 'apps ACL migration must be after Production');
  return {
    filename,
    sql: readFileSync(path.join(MIGRATIONS_DIR, filename), 'utf8'),
  };
}

function matrix() {
  return JSON.parse(readFileSync(MATRIX_PATH, 'utf8'));
}

function tableGrantMap(sql) {
  const grants = new Map();
  const statements = sql.match(/^\s*GRANT\b[\s\S]*?;/gmiu) ?? [];
  for (const raw of statements) {
    const statement = raw.replace(/--[^\n]*/gu, ' ').replace(/\s+/gu, ' ').trim();
    if (/^GRANT\s+SELECT\s*\(/iu.test(statement)) continue;
    const parts = statement.match(/^GRANT\s+(.+?)\s+ON\s+TABLE\s+(.+?)\s+TO\s+(authenticated|service_role);$/iu);
    if (!parts) continue;
    const privileges = parts[1].split(',').map((value) => value.trim().toUpperCase()).sort();
    for (const relation of parts[2].split(',').map((value) => value.trim())) {
      grants.set(`${relation}|${parts[3]}`, privileges);
    }
  }
  return grants;
}

test('intended ACL matrix is complete, least-privilege, and evidence-backed', () => {
  const artifact = matrix();
  assert.equal(artifact.boundary_migration, '20260829151100');
  assert.equal(artifact.relation_count, 93);
  assert.equal(artifact.relations.length, 93);
  assert.deepEqual(artifact.policy.documented_exceptions, []);

  assert.deepEqual(artifact.managed_platform_default_acl_residual, {
    finding: 'MANAGED_PLATFORM_DEFAULT_ACL_RESIDUAL',
    classification: 'UNMODIFIABLE_BY_STANDARD_PROJECT_MIGRATION',
    owner: 'supabase_admin',
    schema: 'public',
    object_type: 'TABLES',
    remediated: false,
    grant_option: false,
    roles: {
      anon: ['DELETE', 'INSERT', 'MAINTAIN', 'REFERENCES', 'SELECT', 'TRIGGER', 'TRUNCATE', 'UPDATE'],
      authenticated: ['DELETE', 'INSERT', 'MAINTAIN', 'REFERENCES', 'SELECT', 'TRIGGER', 'TRUNCATE', 'UPDATE'],
      service_role: ['DELETE', 'INSERT', 'MAINTAIN', 'REFERENCES', 'SELECT', 'TRIGGER', 'TRUNCATE', 'UPDATE'],
    },
    rationale: [
      'Normal project postgres migrations cannot alter defaults owned by the managed supabase_admin role.',
      'The residual does not block correction of existing postgres-owned Wasla relations.',
      'Customer migration-created objects are expected to be postgres-owned.',
      'The residual remains subject to managed-platform ownership assumptions.',
    ],
  });

  for (const relation of artifact.relations) {
    for (const role of ['PUBLIC', 'anon', 'authenticated', 'service_role']) {
      for (const privilege of relation.roles[role].privileges) {
        assert.ok(ALLOWED_PRIVILEGES.has(privilege), `${relation.schema}.${relation.relation} ${role} ${privilege}`);
        assert.ok(relation.roles[role].evidence[privilege]?.length > 0, 'every preserved privilege needs evidence');
      }
    }
    assert.deepEqual(relation.roles.PUBLIC.privileges, []);
    assert.deepEqual(relation.roles.anon.privileges, []);
  }
});

test('migration hardens postgres defaults without mutating managed-role defaults and resets every Wasla relation', () => {
  const artifact = matrix();
  const { sql } = remediationMigration();
  assert.match(sql, /^BEGIN;/mu);
  assert.match(sql, /COMMIT;\s*$/u);

  assert.match(
    sql,
    /ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public\s+REVOKE ALL PRIVILEGES ON TABLES FROM PUBLIC, anon, authenticated, service_role;/iu,
  );
  assert.doesNotMatch(sql, /ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin/iu);
  assert.doesNotMatch(sql, /\bSET\s+(?:LOCAL\s+)?ROLE\s+supabase_admin\b/iu);

  const revoke = sql.match(/REVOKE ALL PRIVILEGES ON TABLE\s+([\s\S]*?)\s+FROM PUBLIC, anon, authenticated, service_role;/iu);
  assert.ok(revoke, 'migration must contain an explicit all-role relation reset');
  const revokedRelations = new Set(revoke[1].split(',').map((value) => value.trim()));
  const expectedRelations = new Set(
    artifact.relations.map((relation) => `${relation.schema}.${relation.relation}`),
  );
  assert.deepEqual(revokedRelations, expectedRelations);
});

test('migration grants exactly the reviewed CRUD matrix and B7 safe columns', () => {
  const artifact = matrix();
  const { sql } = remediationMigration();
  const actual = tableGrantMap(sql);
  const expected = new Map();
  for (const relation of artifact.relations) {
    for (const role of ['authenticated', 'service_role']) {
      const privileges = relation.roles[role].privileges;
      if (privileges.length > 0) {
        expected.set(`${relation.schema}.${relation.relation}|${role}`, [...privileges].sort());
      }
    }
  }
  assert.deepEqual(actual, expected);

  assert.match(
    sql,
    /GRANT SELECT\s*\(\s*id,\s*name,\s*name_en,\s*cr_number,\s*notes,\s*created_at,\s*mol_establishment_number,\s*address,\s*tax_number\s*\)\s*ON TABLE public\.trade_registers\s*TO authenticated;/iu,
  );
  assert.doesNotMatch(sql, /GRANT\s+SELECT\s+ON TABLE public\.trade_registers\s+TO authenticated/iu);
  assert.doesNotMatch(sql, /employer_iban|employer_bank_code/iu);
});

test('migration changes only table/default ACLs and contains no privilege widening', () => {
  const { sql } = remediationMigration();
  assert.doesNotMatch(sql, /\b(?:CREATE|ALTER|DROP)\s+(?:FUNCTION|POLICY)\b/iu);
  assert.doesNotMatch(sql, /\bALTER\s+TABLE\b/iu);
  assert.doesNotMatch(sql, /\b(?:INSERT\s+INTO|UPDATE\s+\S+\s+SET|DELETE\s+FROM|TRUNCATE\s+TABLE)\b/iu);
  assert.doesNotMatch(sql, /\bDO\s*\$|\bEXECUTE\b/iu);

  for (const statement of sql.match(/^\s*GRANT\b[\s\S]*?;/gmiu) ?? []) {
    for (const unsafe of UNSAFE_PRIVILEGES) {
      assert.doesNotMatch(statement, new RegExp(`\\b${unsafe}\\b`, 'iu'));
    }
  }
});

// Production ACL gap after 20260903113612: the rider notification read path
// still needs service_role SELECT on public.apps.
test('apps ACL migration grants only the missing service-role read permission', () => {
  const { sql } = appsAclMigration();
  const grantStatements = (sql.match(/^\s*GRANT\b[\s\S]*?;/gmiu) ?? [])
    .map((statement) => statement.replace(/--[^\n]*/gu, ' ').replace(/\s+/gu, ' ').trim());

  assert.match(sql, /^\s*BEGIN;\s*$/mu);
  assert.match(sql, /COMMIT;\s*$/u);
  assert.deepEqual(grantStatements, ['GRANT SELECT ON TABLE public.apps TO service_role;']);
  assert.doesNotMatch(sql, /\bREVOKE\b/iu);
  assert.doesNotMatch(sql, /\b(?:CREATE|ALTER|DROP)\s+(?:FUNCTION|POLICY|TABLE)\b/iu);
  assert.doesNotMatch(sql, /\b(?:INSERT|UPDATE|DELETE|TRUNCATE|REFERENCES|TRIGGER|MAINTAIN)\b/iu);
});
