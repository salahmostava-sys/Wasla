import assert from 'node:assert/strict';
import test from 'node:test';

import {
  attributePendingDifferences,
  parsePendingStatements,
  stripSqlNoise,
  unmatchedStatementIntents,
} from './prepush-pending-attribution.mjs';

test('parsePendingStatements extracts drop policy, create trigger and column defaults', () => {
  const intents = parsePendingStatements(`
    ALTER TABLE public.system_settings
      ALTER COLUMN project_name_ar SET DEFAULT '',
      ALTER COLUMN project_name_en SET DEFAULT '';

    DROP POLICY IF EXISTS "Active users can view spare_parts" ON public.spare_parts;

    DROP TRIGGER IF EXISTS telegram_rider_requests_updated_at ON public.telegram_rider_requests;
    CREATE TRIGGER telegram_rider_requests_updated_at
      BEFORE UPDATE ON public.telegram_rider_requests
      FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  `);

  assert.deepEqual(
    intents.filter((intent) => intent.type === 'set_column_default').map((intent) => intent.column),
    ['project_name_ar', 'project_name_en'],
  );
  assert.equal(
    intents.find((intent) => intent.type === 'set_column_default').expression,
    "''",
  );
  assert.deepEqual(
    intents.filter((intent) => intent.type === 'drop_policy').map((intent) => intent.policy),
    ['Active users can view spare_parts'],
  );
  assert.deepEqual(
    intents.filter((intent) => intent.type === 'create_trigger').map((intent) => intent.trigger),
    ['telegram_rider_requests_updated_at'],
  );
});

test('stripSqlNoise removes comments and dollar-quoted bodies so DDL inside a function cannot be attributed', () => {
  const intents = parsePendingStatements(`
    -- DROP POLICY IF EXISTS "commented out" ON public.widgets;
    CREATE OR REPLACE FUNCTION public.f() RETURNS void LANGUAGE plpgsql AS $$
    BEGIN
      DROP POLICY IF EXISTS "inside body" ON public.widgets;
    END;
    $$;
  `);
  assert.deepEqual(intents, []);
  assert.ok(!stripSqlNoise('/* DROP POLICY x ON y */ select 1;').includes('DROP POLICY'));
});

test('a difference is attributed only when production holds the pre-migration value', () => {
  const effect = {
    section: 'routines',
    id: 'public|f(integer)',
    kind: 'field',
    field: 'routine_body',
    local: 'NEW BODY',
    remote: 'OLD BODY',
  };
  const material = {
    section: 'routines',
    id: 'public|f(integer)',
    kind: 'field',
    field: 'routine_body',
    local: 'NEW BODY',
    remote: 'OLD BODY',
  };

  const result = attributePendingDifferences({
    materialDifferences: [material],
    pendingEffects: [effect],
  });
  assert.equal(result.expected.length, 1);
  assert.equal(result.expected[0].attribution, 'catalog');
  assert.equal(result.unexplained.length, 0);
  assert.equal(result.conflicts.length, 0);
});

test('an object the pending SQL touches but which drifted independently is a conflict, not expected', () => {
  const result = attributePendingDifferences({
    materialDifferences: [{
      section: 'routines',
      id: 'public|f(integer)',
      kind: 'field',
      field: 'routine_body',
      local: 'NEW BODY',
      remote: 'SOMETHING ELSE ENTIRELY',
    }],
    pendingEffects: [{
      section: 'routines',
      id: 'public|f(integer)',
      kind: 'field',
      field: 'routine_body',
      local: 'NEW BODY',
      remote: 'OLD BODY',
    }],
  });
  assert.equal(result.expected.length, 0);
  assert.equal(result.conflicts.length, 1);
  assert.match(result.conflicts[0].evidence, /drifted independently/u);
});

test('statement attribution explains production-only fixes that are local no-ops', () => {
  const statements = parsePendingStatements(`
    ALTER TABLE public.system_settings ALTER COLUMN project_name_ar SET DEFAULT '';
    DROP POLICY IF EXISTS "Active users can view spare_parts" ON public.spare_parts;
    CREATE TRIGGER t BEFORE UPDATE ON public.things FOR EACH ROW EXECUTE FUNCTION public.g();
  `);

  const result = attributePendingDifferences({
    materialDifferences: [
      { section: 'policies', id: 'public|spare_parts|Active users can view spare_parts|SELECT', kind: 'remote-only' },
      { section: 'triggers', id: 'public|things|t', kind: 'remote-missing' },
      {
        section: 'columns',
        id: 'public|system_settings|project_name_ar',
        kind: 'field',
        field: 'default_expression',
        local: "''::text",
        remote: "'Wasla'::text",
      },
    ],
    pendingStatements: statements,
  });

  assert.equal(result.expected.length, 3);
  assert.equal(result.unexplained.length, 0);
  assert.ok(result.expected.every((item) => item.attribution === 'statement'));
});

test('statement attribution fails closed when the local target is not what the statement asserts', () => {
  const statements = parsePendingStatements(
    "ALTER TABLE public.system_settings ALTER COLUMN project_name_ar SET DEFAULT '';",
  );
  const result = attributePendingDifferences({
    materialDifferences: [{
      section: 'columns',
      id: 'public|system_settings|project_name_ar',
      kind: 'field',
      field: 'default_expression',
      local: "'something else'::text",
      remote: "'Wasla'::text",
    }],
    pendingStatements: statements,
  });
  assert.equal(result.expected.length, 0);
  assert.equal(result.unexplained.length, 1);
});

test('statement attribution respects direction: a policy only local cannot be explained by DROP POLICY', () => {
  const statements = parsePendingStatements(
    'DROP POLICY IF EXISTS "p" ON public.t;',
  );
  const result = attributePendingDifferences({
    materialDifferences: [
      // remote-missing means local has it and Production does not — dropping it
      // locally cannot explain that.
      { section: 'policies', id: 'public|t|p|SELECT', kind: 'remote-missing' },
    ],
    pendingStatements: statements,
  });
  assert.equal(result.expected.length, 0);
  assert.equal(result.unexplained.length, 1);
});

test('preStateDrift decides conflicts using comparator semantics, not raw value equality', () => {
  const effect = {
    section: 'routines',
    id: 'public|f(integer)',
    kind: 'field',
    field: 'routine_body',
    local: 'NEW BODY',
    remote: 'OLD BODY',
  };
  // Production's body is a comment/whitespace variant of the pre-state body, so
  // the comparator normalizes it away and it is absent from preStateDrift.
  const material = {
    section: 'routines',
    id: 'public|f(integer)',
    kind: 'field',
    field: 'routine_body',
    local: 'NEW BODY',
    remote: 'OLD BODY /* cosmetic */',
  };

  const attributed = attributePendingDifferences({
    materialDifferences: [material],
    pendingEffects: [effect],
    preStateDrift: [],
  });
  assert.equal(attributed.expected.length, 1, 'normalized-only pre-state difference is not a conflict');
  assert.equal(attributed.conflicts.length, 0);

  // The same object listed in preStateDrift means Production genuinely drifted.
  const conflicting = attributePendingDifferences({
    materialDifferences: [material],
    pendingEffects: [effect],
    preStateDrift: [{ section: 'routines', id: 'public|f(integer)', kind: 'field', field: 'routine_body' }],
  });
  assert.equal(conflicting.expected.length, 0);
  assert.equal(conflicting.conflicts.length, 1);
});

test('unrelated drift stays unexplained so the gate fails closed', () => {
  const result = attributePendingDifferences({
    materialDifferences: [
      { section: 'grants', id: 'public|widgets|anon|SELECT', kind: 'remote-only' },
    ],
    pendingEffects: [],
    pendingStatements: parsePendingStatements('DROP POLICY IF EXISTS "p" ON public.t;'),
  });
  assert.equal(result.expected.length, 0);
  assert.equal(result.unexplained.length, 1);
});

test('unmatchedStatementIntents reports statements that explained nothing', () => {
  const statements = parsePendingStatements('DROP POLICY IF EXISTS "p" ON public.t;');
  const { expected } = attributePendingDifferences({
    materialDifferences: [],
    pendingStatements: statements,
  });
  assert.equal(unmatchedStatementIntents(statements, expected).length, 1);
});
