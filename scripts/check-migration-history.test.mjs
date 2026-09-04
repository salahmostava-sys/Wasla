import assert from 'node:assert/strict';
import test from 'node:test';

import {
  evaluateBaselineChanges,
  evaluateChanges,
  extractDefinedObjects,
  findDuplicateDefinitions,
  splitSqlStatements,
} from './check-migration-history.mjs';

test('keeps function bodies with semicolons in one statement', () => {
  const statements = splitSqlStatements(
    'CREATE FUNCTION public.f() RETURNS void AS $$ BEGIN PERFORM 1; END; $$ LANGUAGE plpgsql; SELECT 1;',
  );
  assert.equal(statements.length, 2);
});

test('extracts schema objects and overloaded function identities', () => {
  const objects = extractDefinedObjects(`
    CREATE OR REPLACE VIEW public.sample_view AS SELECT 1;
    CREATE FUNCTION public.sample(p_id uuid) RETURNS void LANGUAGE sql AS $$ SELECT; $$;
    CREATE FUNCTION public.sample(p_id text) RETURNS void LANGUAGE sql AS $$ SELECT; $$;
    CREATE POLICY "read sample" ON public.samples FOR SELECT USING (true);
    CREATE TRIGGER touch_sample BEFORE UPDATE ON public.samples
      FOR EACH ROW EXECUTE FUNCTION public.touch_row();
  `);

  assert.deepEqual(objects, [
    'view:public.sample_view',
    'function:public.sample(p_id uuid)',
    'function:public.sample(p_id text)',
    'policy:public.samples:read sample',
    'trigger:public.samples:touch_sample',
  ]);
});

test('finds repeated definitions across newly added migrations', () => {
  const duplicates = findDuplicateDefinitions([
    { name: 'one.sql', sql: 'CREATE OR REPLACE VIEW public.dashboard AS SELECT 1;' },
    { name: 'two.sql', sql: 'CREATE OR REPLACE VIEW public.dashboard AS SELECT 2;' },
  ]);

  assert.deepEqual(duplicates, [
    { object: 'view:public.dashboard', occurrences: ['one.sql', 'two.sql'] },
  ]);
});

test('blocks edits to applied history and backdated additions', () => {
  const errors = evaluateChanges({
    immutableThrough: '20260813150000',
    changes: [
      { status: 'M', path: 'supabase/migrations/20260813140000_effective_permission_precedence.sql' },
      { status: 'A', path: 'supabase/migrations/20260812003000_backdated.sql' },
    ],
    newFiles: [],
  });

  assert.equal(errors.length, 2);
  assert.match(errors[0], /immutable/u);
  assert.match(errors[1], /newer than/u);
});

test('allows one forward-only migration for one object', () => {
  const errors = evaluateChanges({
    immutableThrough: '20260813150000',
    changes: [{ status: 'A', path: 'supabase/migrations/20260813160000_dashboard.sql' }],
    newFiles: [
      {
        name: 'supabase/migrations/20260813160000_dashboard.sql',
        sql: 'CREATE OR REPLACE VIEW public.dashboard AS SELECT 1;',
      },
    ],
  });

  assert.deepEqual(errors, []);
});

test('blocks canonical baseline edits outside an approved maintenance workflow', () => {
  const errors = evaluateBaselineChanges(
    [{ status: 'M', path: 'supabase/baseline/003_operations.sql' }],
    {
      maintenanceRequested: false,
      branch: 'chore/supabase-prepush-gate',
      baselineDirectory: 'supabase/baseline',
      baselineSqlFiles: ['003_operations.sql'],
      maintenancePolicy: { approvedBranches: ['chore/supabase-prepush-gate'] },
    },
  );

  assert.deepEqual(errors, [
    'Baseline SQL is protected (M): supabase/baseline/003_operations.sql',
  ]);
});

test('allows listed baseline files only on the explicitly approved maintenance branch', () => {
  const errors = evaluateBaselineChanges(
    [{ status: 'M', path: 'supabase/baseline/003_operations.sql' }],
    {
      maintenanceRequested: true,
      branch: 'chore/supabase-prepush-gate',
      baselineDirectory: 'supabase/baseline',
      baselineSqlFiles: ['003_operations.sql'],
      maintenancePolicy: { approvedBranches: ['chore/supabase-prepush-gate'] },
    },
  );

  assert.deepEqual(errors, []);
});

test('rejects baseline maintenance on an unapproved branch', () => {
  const errors = evaluateBaselineChanges(
    [{ status: 'M', path: 'supabase/baseline/003_operations.sql' }],
    {
      maintenanceRequested: true,
      branch: 'main',
      baselineDirectory: 'supabase/baseline',
      baselineSqlFiles: ['003_operations.sql'],
      maintenancePolicy: { approvedBranches: ['chore/supabase-prepush-gate'] },
    },
  );

  assert.deepEqual(errors, ['Baseline maintenance is not approved on branch main']);
});

test('rejects unlisted baseline SQL even during approved maintenance', () => {
  const errors = evaluateBaselineChanges(
    [{ status: 'A', path: 'supabase/baseline/009_unreviewed.sql' }],
    {
      maintenanceRequested: true,
      branch: 'chore/supabase-prepush-gate',
      baselineDirectory: 'supabase/baseline',
      baselineSqlFiles: ['003_operations.sql'],
      maintenancePolicy: { approvedBranches: ['chore/supabase-prepush-gate'] },
    },
  );

  assert.deepEqual(errors, [
    'Baseline maintenance may edit only listed canonical files: supabase/baseline/009_unreviewed.sql',
  ]);
});
