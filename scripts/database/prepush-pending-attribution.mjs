/**
 * Attribution of catalog differences to pending (not-yet-pushed) migrations.
 *
 * Production does not contain the pending migrations yet, so comparing a local
 * replay that *does* contain them against the linked remote necessarily reports
 * differences. Treating those as unexplained Production drift is wrong; ignoring
 * them because of the filename they came from is worse. This module proves the
 * attribution instead, and anything it cannot prove stays unexplained so the
 * gate fails closed.
 *
 * Two independent mechanisms, because pending migrations produce two different
 * kinds of difference:
 *
 *   1. CATALOG-DERIVED. Replay the baseline twice — once with only the
 *      migrations Production already has, once with the pending ones applied on
 *      top — and diff the two catalogs. That diff IS what the pending SQL does
 *      to a database, observed rather than parsed. A remote-vs-local difference
 *      is attributed only when the pending effect explains BOTH sides:
 *      Production still holds the pre-migration value AND local holds the
 *      post-migration value. If Production holds something else, the object
 *      drifted independently and the difference is reported as a conflict.
 *
 *   2. STATEMENT-DERIVED. A migration that repairs Production can be a complete
 *      no-op locally, because the baseline already encodes the intended state
 *      (a policy the baseline never created, a trigger it already creates, a
 *      default it already sets). Mechanism 1 sees nothing for those, so the
 *      exact DDL statement is matched against the difference, and the local
 *      target must equal what the statement asserts. Only a small set of
 *      statement forms is understood; anything else is not attributable.
 */

const IDENTIFIER = String.raw`(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_$]*)`;

function unquote(identifier) {
  const trimmed = String(identifier).trim();
  return trimmed.startsWith('"') && trimmed.endsWith('"')
    ? trimmed.slice(1, -1)
    : trimmed;
}

function splitQualified(reference) {
  const parts = String(reference)
    .trim()
    .match(new RegExp(`(${IDENTIFIER})(?:\\s*\\.\\s*(${IDENTIFIER}))?`, 'u'));
  if (!parts) return null;
  return parts[2]
    ? { schema: unquote(parts[1]), name: unquote(parts[2]) }
    : { schema: 'public', name: unquote(parts[1]) };
}

function stableKey(value) {
  return JSON.stringify(value, (_key, inner) => {
    if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
      return Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
    }
    return inner;
  });
}

function sameValue(left, right) {
  return stableKey(left ?? null) === stableKey(right ?? null);
}

function differenceKey(difference) {
  return [
    difference.section,
    difference.id,
    difference.kind ?? '',
    difference.field ?? '',
  ].join('\u0000');
}

/**
 * Strip a trailing PostgreSQL cast and outer whitespace so a default written as
 * `''` in a migration compares equal to `''::text` as the catalog reports it.
 */
function normalizeDefaultExpression(value) {
  if (value === null || value === undefined) return null;
  let text = String(value).trim();
  while (/::\s*[A-Za-z_][A-Za-z0-9_ ."]*$/u.test(text)) {
    text = text.replace(/::\s*[A-Za-z_][A-Za-z0-9_ ."]*$/u, '').trim();
  }
  return text;
}

/**
 * Remove line and block comments plus dollar-quoted bodies, so statement
 * scanning never matches DDL that only appears inside a function body or a
 * comment. Function bodies are handled by mechanism 1, not by parsing.
 */
export function stripSqlNoise(sql) {
  let output = '';
  let index = 0;
  const text = String(sql);

  while (index < text.length) {
    const rest = text.slice(index);

    if (rest.startsWith('--')) {
      const end = text.indexOf('\n', index);
      index = end === -1 ? text.length : end;
      continue;
    }
    if (rest.startsWith('/*')) {
      const end = text.indexOf('*/', index + 2);
      index = end === -1 ? text.length : end + 2;
      continue;
    }
    if (rest.startsWith("'")) {
      const end = text.indexOf("'", index + 1);
      const stop = end === -1 ? text.length : end + 1;
      output += text.slice(index, stop);
      index = stop;
      continue;
    }
    const dollar = rest.match(/^\$([A-Za-z_][A-Za-z0-9_]*)?\$/u);
    if (dollar) {
      const tag = dollar[0];
      const end = text.indexOf(tag, index + tag.length);
      // Replace the body with a space so `AS $$ ... $$` cannot leak DDL.
      output += ' ';
      index = end === -1 ? text.length : end + tag.length;
      continue;
    }
    output += text[index];
    index += 1;
  }

  return output;
}

/**
 * Extract the statement intents this module knows how to attribute.
 * Unrecognised statements are simply not returned — they can never explain a
 * difference, which keeps the gate fail-closed by construction.
 */
export function parsePendingStatements(sqlText) {
  const sql = stripSqlNoise(sqlText);
  const intents = [];

  const dropPolicy = new RegExp(
    String.raw`DROP\s+POLICY\s+(?:IF\s+EXISTS\s+)?(${IDENTIFIER})\s+ON\s+(${IDENTIFIER}(?:\s*\.\s*${IDENTIFIER})?)`,
    'giu',
  );
  for (const match of sql.matchAll(dropPolicy)) {
    const relation = splitQualified(match[2]);
    if (!relation) continue;
    intents.push({
      type: 'drop_policy',
      schema: relation.schema,
      relation: relation.name,
      policy: unquote(match[1]),
    });
  }

  const createTrigger = new RegExp(
    String.raw`CREATE\s+(?:OR\s+REPLACE\s+)?(?:CONSTRAINT\s+)?TRIGGER\s+(${IDENTIFIER})\s+[\s\S]*?\sON\s+(${IDENTIFIER}(?:\s*\.\s*${IDENTIFIER})?)`,
    'giu',
  );
  for (const match of sql.matchAll(createTrigger)) {
    const relation = splitQualified(match[2]);
    if (!relation) continue;
    intents.push({
      type: 'create_trigger',
      schema: relation.schema,
      relation: relation.name,
      trigger: unquote(match[1]),
    });
  }

  // ALTER TABLE t ALTER COLUMN c SET DEFAULT expr [, ALTER COLUMN c2 SET DEFAULT expr2]
  const alterTable = new RegExp(
    String.raw`ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(${IDENTIFIER}(?:\s*\.\s*${IDENTIFIER})?)([\s\S]*?);`,
    'giu',
  );
  for (const match of sql.matchAll(alterTable)) {
    const relation = splitQualified(match[1]);
    if (!relation) continue;
    const setDefault = new RegExp(
      String.raw`ALTER\s+(?:COLUMN\s+)?(${IDENTIFIER})\s+SET\s+DEFAULT\s+([^,;]+)`,
      'giu',
    );
    for (const column of match[2].matchAll(setDefault)) {
      intents.push({
        type: 'set_column_default',
        schema: relation.schema,
        relation: relation.name,
        column: unquote(column[1]),
        expression: normalizeDefaultExpression(column[2]),
      });
    }
  }

  return intents;
}

function statementExplains(difference, intent) {
  const parts = String(difference.id).split('|');

  if (intent.type === 'drop_policy') {
    // Production still has a policy the migration drops; local no longer has it.
    if (difference.section !== 'policies' || difference.kind !== 'remote-only') return false;
    const [schema, relation, policy] = parts;
    return schema === intent.schema && relation === intent.relation && policy === intent.policy;
  }

  if (intent.type === 'create_trigger') {
    // Local has a trigger the migration creates; Production is missing it.
    if (difference.section !== 'triggers' || difference.kind !== 'remote-missing') return false;
    const [schema, relation, trigger] = parts;
    return schema === intent.schema && relation === intent.relation && trigger === intent.trigger;
  }

  if (intent.type === 'set_column_default') {
    if (difference.section !== 'columns') return false;
    if (difference.kind !== 'field' || difference.field !== 'default_expression') return false;
    const [schema, relation, column] = parts;
    if (schema !== intent.schema || relation !== intent.relation || column !== intent.column) {
      return false;
    }
    // The local target must be exactly what the statement asserts, otherwise the
    // statement does not explain this difference.
    return normalizeDefaultExpression(difference.local) === intent.expression;
  }

  return false;
}

/**
 * Classify each material difference between the linked remote and the local
 * replay that includes the pending migrations.
 *
 * @param {object[]} materialDifferences remote-vs-local material differences
 * @param {object[]} pendingEffects      pre-vs-post differences produced by replaying the pending SQL
 * @param {object[]} pendingStatements   intents from parsePendingStatements
 * @returns {{expected: object[], conflicts: object[], unexplained: object[]}}
 */
export function attributePendingDifferences({
  materialDifferences = [],
  pendingEffects = [],
  pendingStatements = [],
  preStateDrift = null,
}) {
  const effectsByKey = new Map(pendingEffects.map((effect) => [differenceKey(effect), effect]));
  // Objects that already differ MATERIALLY between Production and the
  // pre-pending replay. Membership here is what "Production drifted
  // independently" means; raw value inequality is not, because Production and
  // the baseline routinely differ in ways the comparator normalizes away
  // (comment and whitespace variants of the same routine body, for example).
  // When no pre-state comparison is supplied, fall back to strict value
  // equality, which is the conservative choice.
  const preDriftKeys = preStateDrift
    ? new Set(preStateDrift.map((entry) => differenceKey(entry)))
    : null;
  const expected = [];
  const conflicts = [];
  const unexplained = [];

  for (const difference of materialDifferences) {
    const key = differenceKey(difference);
    const effect = effectsByKey.get(key);

    if (effect) {
      // The pending SQL changes this exact object/field. Attribute it only if
      // Production still holds the pre-migration value and local holds the
      // post-migration value:
      //   production state + pending action = local target
      const productionMatchesPreState = preDriftKeys
        ? !preDriftKeys.has(key)
        : sameValue(difference.remote, effect.remote);
      const localMatchesPostState = sameValue(difference.local, effect.local);

      if (productionMatchesPreState && localMatchesPostState) {
        expected.push({
          ...difference,
          attribution: 'catalog',
          evidence:
            'replaying the pending SQL changes this object from the value Production still holds to the local target',
        });
        continue;
      }

      conflicts.push({
        ...difference,
        attribution: 'conflict',
        evidence: productionMatchesPreState
          ? 'local value does not match the replayed pending result'
          : 'Production does not hold the pre-migration value, so this object drifted independently',
      });
      continue;
    }

    const intent = pendingStatements.find((candidate) => statementExplains(difference, candidate));
    if (intent) {
      expected.push({
        ...difference,
        attribution: 'statement',
        evidence: `explained by pending statement ${intent.type} on ${intent.schema}.${intent.relation}`,
      });
      continue;
    }

    unexplained.push(difference);
  }

  return { expected, conflicts, unexplained };
}

/**
 * Statement intents that did not explain any difference. After a successful
 * push each of these should have been a no-op; before a push, an intent that
 * matches nothing usually means the migration targets an object that is already
 * in its intended state on both sides — worth reporting, never fatal.
 */
export function unmatchedStatementIntents(pendingStatements, expected) {
  const used = new Set(
    expected
      .filter((item) => item.attribution === 'statement')
      .map((item) => item.evidence),
  );
  return pendingStatements.filter(
    (intent) => !used.has(`explained by pending statement ${intent.type} on ${intent.schema}.${intent.relation}`),
  );
}
