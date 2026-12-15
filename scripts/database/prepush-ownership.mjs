import { readFileSync } from 'node:fs';
import path from 'node:path';

export const PLATFORM_MANAGED_SCHEMAS = [
  '_realtime',
  'auth',
  'cron',
  'extensions',
  'graphql',
  'graphql_public',
  'net',
  'realtime',
  'storage',
  'supabase_functions',
  'supabase_migrations',
  'vault',
];

export const PLATFORM_MANAGED_TRIGGERS = [
  'storage|buckets|protect_bucket_control_insert',
  'storage|buckets|protect_bucket_control_update',
  'storage|buckets|protect_bucket_control_update_role',
  'storage|buckets|enforce_versioning_status_transition',
  'storage|buckets|protect_active_lifecycle_states',
  'storage|buckets|wake_lifecycle_on_policy_write',
  'storage|buckets|wake_lifecycle_on_versioning_enable',
  'storage|buckets|enforce_bucket_name_length_trigger',
  'storage|buckets|protect_buckets_delete',
  'storage|objects|protect_objects_delete',
  'storage|objects|update_objects_updated_at',
];

function toSet(values = []) {
  return new Set(values);
}

function registryObjectKeys(registry) {
  return Object.keys(registry).map((key) => {
    const at = key.lastIndexOf('@');
    if (at < 0) return null;
    const objectName = key.slice(0, at).replace(/^"|"$/gu, '');
    const target = key.slice(at + 1);
    const dot = target.indexOf('.');
    if (dot < 0) return null;
    return `${target.slice(0, dot)}|${target.slice(dot + 1)}|${objectName}`;
  }).filter(Boolean);
}

export function buildOwnershipManifest({
  waslaOwnedSchemas = [],
  waslaOwnedPolicies = [],
  waslaOwnedTriggers = [],
  platformManagedSchemas = PLATFORM_MANAGED_SCHEMAS,
  platformManagedTriggers = PLATFORM_MANAGED_TRIGGERS,
} = {}) {
  const waslaSchemas = toSet(waslaOwnedSchemas);
  const platformSchemas = toSet(platformManagedSchemas);
  for (const schema of waslaSchemas) {
    if (platformSchemas.has(schema)) {
      throw new Error(`Schema ${schema} cannot be both Wasla-owned and platform-managed`);
    }
  }
  return {
    waslaOwnedSchemas: waslaSchemas,
    waslaOwnedPolicies: toSet(waslaOwnedPolicies),
    waslaOwnedTriggers: toSet(waslaOwnedTriggers),
    platformManagedSchemas: platformSchemas,
    platformManagedTriggers: toSet(platformManagedTriggers),
  };
}

export function loadOwnershipManifest(repoRoot) {
  const baselineDir = path.join(repoRoot, 'supabase', 'baseline');
  const summary = JSON.parse(readFileSync(path.join(baselineDir, 'registry_summary.json'), 'utf8'));
  const policies = JSON.parse(readFileSync(path.join(baselineDir, 'registry_policies_full.json'), 'utf8'));
  const triggers = JSON.parse(readFileSync(path.join(baselineDir, 'registry_triggers.json'), 'utf8'));
  return buildOwnershipManifest({
    waslaOwnedSchemas: summary.schemas,
    waslaOwnedPolicies: registryObjectKeys(policies),
    waslaOwnedTriggers: registryObjectKeys(triggers),
  });
}

function schemaOf(entry) {
  if (typeof entry === 'string') return entry;
  return entry?.schema_name ?? null;
}

function ownershipForEntry(section, entry, manifest) {
  const schema = schemaOf(entry);
  if (!schema) return 'UNKNOWN';
  if (manifest.waslaOwnedSchemas.has(schema)) return 'WASLA_OWNED';
  if (entry?.extension_name) return 'EXTENSION_MANAGED';
  if (!manifest.platformManagedSchemas.has(schema)) return 'UNKNOWN';
  const key = `${schema}|${entry.relation_name}|${section === 'policies' ? entry.policy_name : entry.trigger_name}`;
  if (section === 'policies' && manifest.waslaOwnedPolicies.has(key)) return 'WASLA_OWNED';
  if (section === 'triggers' && manifest.waslaOwnedTriggers.has(key)) return 'WASLA_OWNED';
  if (section === 'triggers' && manifest.platformManagedTriggers.has(key)) return 'SUPABASE_MANAGED';
  if (section === 'policies' || section === 'triggers') return 'UNKNOWN';
  return schema === 'extensions' ? 'EXTENSION_MANAGED' : 'SUPABASE_MANAGED';
}

function isPlatformRuntimePair(section, left, right, manifest) {
  if (section !== 'policies' && section !== 'triggers') return false;
  const schema = schemaOf(left);
  return schema != null
    && schema === schemaOf(right)
    && manifest.platformManagedSchemas.has(schema);
}

export function classifyLintIssues(issues, manifest) {
  const result = { wasla: [], external: [], unknown: [] };
  for (const issue of issues) {
    const [schema] = String(issue.function ?? '').split('.', 1);
    const ownership = ownershipForEntry('lint', { schema_name: schema }, manifest);
    if (ownership === 'WASLA_OWNED') result.wasla.push(issue);
    else if (ownership === 'UNKNOWN') result.unknown.push(issue);
    else result.external.push({ ...issue, ownership });
  }
  return result;
}

const KEY_BY_SECTION = {
  schemas: (entry) => String(entry),
  relations: (entry) => [entry.schema_name, entry.relation_name, entry.relation_kind].join('|'),
  columns: (entry) => [entry.schema_name, entry.relation_name, entry.column_name].join('|'),
  constraints: (entry) => [entry.schema_name, entry.relation_name, entry.constraint_name].join('|'),
  indexes: (entry) => [entry.schema_name, entry.index_name].join('|'),
  routines: (entry) => [entry.schema_name, entry.identity].join('|'),
  views: (entry) => [entry.schema_name, entry.view_name].join('|'),
  triggers: (entry) => [entry.schema_name, entry.relation_name, entry.trigger_name].join('|'),
  policies: (entry) => [entry.schema_name, entry.relation_name, entry.policy_name, entry.command].join('|'),
  grants: (entry) => [entry.schema_name, entry.relation_name, entry.grantee, entry.privilege_type].join('|'),
  enums: (entry) => [entry.schema_name, entry.type_name, entry.sort_order].join('|'),
  publication_tables: (entry) => [entry.publication_name, entry.schema_name, entry.relation_name].join('|'),
};

function lineEndings(value) {
  return typeof value === 'string' ? value.replaceAll('\r\n', '\n') : value;
}

function normalizeSqlCommentsAndWhitespace(value) {
  if (typeof value !== 'string') return value;
  let output = '';
  let state = 'normal';
  let dollarTag = null;

  for (let index = 0; index < value.length; index += 1) {
    const current = value[index];
    const next = value[index + 1];

    if (state === 'line-comment') {
      if (current === '\n' || current === '\r') {
        output += ' ';
        state = 'normal';
      }
      continue;
    }
    if (state === 'block-comment') {
      if (current === '*' && next === '/') {
        output += ' ';
        state = 'normal';
        index += 1;
      }
      continue;
    }
    if (state === 'single-quote') {
      output += current;
      if (current === "'" && next === "'") {
        output += next;
        index += 1;
      } else if (current === "'") {
        state = 'normal';
      }
      continue;
    }
    if (state === 'double-quote') {
      output += current;
      if (current === '"' && next === '"') {
        output += next;
        index += 1;
      } else if (current === '"') {
        state = 'normal';
      }
      continue;
    }
    if (state === 'dollar-quote') {
      if (value.startsWith(dollarTag, index)) {
        output += dollarTag;
        index += dollarTag.length - 1;
        state = 'normal';
      } else {
        output += current;
      }
      continue;
    }

    if (current === '-' && next === '-') {
      state = 'line-comment';
      index += 1;
    } else if (current === '/' && next === '*') {
      state = 'block-comment';
      index += 1;
    } else if (current === "'") {
      output += current;
      state = 'single-quote';
    } else if (current === '"') {
      output += current;
      state = 'double-quote';
    } else if (current === '$') {
      const match = value.slice(index).match(/^\$[A-Za-z_][A-Za-z0-9_]*\$|^\$\$/u);
      if (match) {
        dollarTag = match[0];
        output += dollarTag;
        index += dollarTag.length - 1;
        state = 'dollar-quote';
      } else {
        output += current;
      }
    } else {
      output += current;
    }
  }

  return output
    .replace(/\s+/gu, ' ')
    // Comments may sit directly beside punctuation. Once comments are removed,
    // whitespace around these SQL separators is representation-only; whitespace
    // between words remains significant and is deliberately preserved.
    .replace(/ ?([,;]) ?/gu, '$1')
    .replace(/([\[(])\s*/gu, '$1')
    .replace(/ ?([\])])/gu, '$1')
    .replace(/ ?\. ?/gu, '.')
    .trim();
}

function splitSqlList(value) {
  const items = [];
  let start = 0;
  let state = 'normal';
  for (let index = 0; index < value.length; index += 1) {
    const current = value[index];
    const next = value[index + 1];
    if (state === 'single-quote') {
      if (current === "'" && next === "'") index += 1;
      else if (current === "'") state = 'normal';
      continue;
    }
    if (state === 'double-quote') {
      if (current === '"' && next === '"') index += 1;
      else if (current === '"') state = 'normal';
      continue;
    }
    if (current === "'") state = 'single-quote';
    else if (current === '"') state = 'double-quote';
    else if (current === ',') {
      items.push(value.slice(start, index));
      start = index + 1;
    }
  }
  items.push(value.slice(start));
  return items.map((item) => item.trim());
}

function normalizeConstraintDefinition(value) {
  const normalized = normalizeSqlCommentsAndWhitespace(value);
  if (typeof normalized !== 'string') return normalized;
  return normalized.replace(/\bANY\s*\(\s*ARRAY\[([^\]]*)\]\)/giu, (match, list) => {
    const items = splitSqlList(list);
    // Array order is immaterial for = ANY, but only canonicalize a list whose
    // members are provably string literals with optional type casts. Functions,
    // operators, column references, and other expressions remain byte-strict.
    if (!items.every((item) => /^'(?:''|[^'])*'(?:::[A-Za-z_][A-Za-z0-9_$]*(?:\.[A-Za-z_][A-Za-z0-9_$]*)?)*$/u.test(item))) {
      return match;
    }
    return `ANY(ARRAY[${items.sort((left, right) => left.localeCompare(right)).join(',')}])`;
  });
}

function normalizeViewDefinition(value) {
  const normalized = normalizeSqlCommentsAndWhitespace(value);
  if (typeof normalized !== 'string') return normalized;
  const aliases = new Map();
  let aliasIndex = 0;
  const registerAlias = (alias) => {
    aliasIndex += 1;
    const replacement = `alias_${aliasIndex}`;
    aliases.set(alias, replacement);
    return replacement;
  };
  const reserved = new Set([
    'cross', 'full', 'inner', 'join', 'left', 'limit', 'offset', 'on', 'order',
    'right', 'union', 'where', 'group', 'having', 'window',
  ]);
  let canonical = normalized.replace(
    /\b(from|join)\s+((?:"[^"]+"|[A-Za-z_][A-Za-z0-9_]*)(?:\.(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_]*))?)\s+(?:as\s+)?("[^"]+"|[A-Za-z_][A-Za-z0-9_]*)\b/giu,
    (match, keyword, source, alias) => {
      if (reserved.has(String(alias).toLowerCase())) return match;
      const replacement = registerAlias(alias);
      return `${keyword} ${source} AS ${replacement}`;
    },
  );
  canonical = canonical.replace(
    /\)\s+(?:as\s+)?("[^"]+"|[A-Za-z_][A-Za-z0-9_]*)\s+on\b/giu,
    (match, alias) => `) AS ${registerAlias(alias)} ON`,
  );
  for (const [alias, replacement] of aliases) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    canonical = canonical.replace(new RegExp(`(?<![A-Za-z0-9_"])${escaped}\\.`, 'gu'), `${replacement}.`);
  }
  return canonical;
}

function stableJson(value) {
  const canonicalize = (input) => {
    if (Array.isArray(input)) {
      return input
        .map(canonicalize)
        .sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
    }
    if (input && typeof input === 'object') {
      return Object.fromEntries(
        Object.keys(input).sort((a, b) => Number(a > b) - Number(a < b)).map((key) => [key, canonicalize(input[key])]),
      );
    }
    return input;
  };
  return JSON.stringify(canonicalize(value));
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

function unqualifyReferencedFunctions(expression, references = []) {
  let output = normalizeSqlCommentsAndWhitespace(expression);
  for (const reference of references) {
    const match = reference.match(/^([^.(]+)\.([^.(]+)\(/u);
    if (!match) continue;
    const [, schema, name] = match;
    output = output?.replace(
      new RegExp(`\\b${escapeRegExp(schema)}\\.${escapeRegExp(name)}\\s*\\(`, 'gu'),
      `${name}(`,
    );
    output = output?.replace(
      new RegExp(`"${escapeRegExp(schema)}"\."${escapeRegExp(name)}"\\s*\\(`, 'gu'),
      `${name}(`,
    );
  }
  return output;
}

function normalizeIndexDefinition(value) {
  return normalizeSqlCommentsAndWhitespace(value)?.replace(
    /^(CREATE\s+(?:UNIQUE\s+)?INDEX)\s+\S+\s+ON\s+/iu,
    '$1 <name> ON ',
  );
}

function semanticSignature(section, entry) {
  if (section === 'indexes') {
    if (entry.key_expressions) {
      return JSON.stringify({
        schema: entry.schema_name,
        relation: entry.relation_name,
        unique: entry.indisunique ?? entry.unique,
        accessMethod: entry.access_method,
        keys: entry.key_expressions,
        include: entry.include_expressions ?? [],
        predicate: normalizeSqlCommentsAndWhitespace(entry.predicate),
        operatorClasses: entry.operator_classes ?? [],
        collations: entry.collations ?? [],
      });
    }
    return JSON.stringify({
      schema: entry.schema_name,
      relation: entry.relation_name,
      definition: normalizeIndexDefinition(entry.definition),
    });
  }
  return JSON.stringify({
    schema: entry.schema_name,
    relation: entry.relation_name,
    type: entry.constraint_type,
    definition: normalizeConstraintDefinition(entry.definition),
    deferrable: entry.deferrable ?? false,
    initiallyDeferred: entry.initially_deferred ?? false,
    validated: entry.validated ?? true,
    noInherit: entry.no_inherit ?? false,
  });
}

function record(target, section, id, kind, detail) {
  target.push({ section, id, kind, ...detail });
}

function comparePolicy(left, right, section, id, result) {
  const ignored = new Set([
    'using_expression',
    'check_expression',
    'using_expression_canonical',
    'check_expression_canonical',
    // Legacy catalog snapshots exposed pg_node_tree text here. It embeds
    // database-local OIDs and is therefore not a cross-database fingerprint.
    'using_expression_node',
    'check_expression_node',
    'referenced_functions',
  ]);
  for (const field of new Set([...Object.keys(left), ...Object.keys(right)])) {
    if (ignored.has(field) || JSON.stringify(left[field]) === JSON.stringify(right[field])) continue;
    record(result.material, section, id, 'field', { field, local: left[field], remote: right[field] });
  }
  for (const expression of ['using_expression', 'check_expression']) {
    const canonical = `${expression}_canonical`;
    const displayMatches = JSON.stringify(left[expression]) === JSON.stringify(right[expression]);
    const canonicalMatches = JSON.stringify(left[canonical]) === JSON.stringify(right[canonical]);
    if (displayMatches && canonicalMatches) continue;
    if (!displayMatches && left[canonical] != null && canonicalMatches) {
      record(result.normalized, section, id, 'policy-display', { field: expression });
    } else if (
      stableJson(left.referenced_functions ?? []) === stableJson(right.referenced_functions ?? [])
      && unqualifyReferencedFunctions(left[canonical] ?? left[expression], left.referenced_functions)
        === unqualifyReferencedFunctions(right[canonical] ?? right[expression], right.referenced_functions)
    ) {
      record(result.normalized, section, id, 'policy-proven-qualification', {
        field: expression,
        referencedFunctions: left.referenced_functions ?? [],
      });
    } else {
      record(result.material, section, id, 'policy-semantic', {
        field: expression,
        local: left[expression],
        remote: right[expression],
        localCanonical: left[canonical] ?? null,
        remoteCanonical: right[canonical] ?? null,
      });
    }
  }
}

function compareOwnedEntry(section, id, left, right, result) {
  if (section === 'policies') {
    comparePolicy(left, right, section, id, result);
    return;
  }
  for (const field of new Set([...Object.keys(left), ...Object.keys(right)])) {
    if (JSON.stringify(left[field]) === JSON.stringify(right[field])) continue;
    if (section === 'columns' && field === 'ordinal_position') {
      record(result.normalized, section, id, 'ordinal-position', { field });
      continue;
    }
    if (section === 'routines' && field === 'routine_body') {
      if (normalizeSqlCommentsAndWhitespace(left[field]) === normalizeSqlCommentsAndWhitespace(right[field])) {
        record(result.normalized, section, id, 'comments-whitespace', { field });
      } else {
        record(result.material, section, id, 'field', { field, local: left[field], remote: right[field] });
      }
      continue;
    }
    if (section === 'routines' && (field === 'config' || field === 'execute_acl')) {
      if (stableJson(left[field] ?? []) === stableJson(right[field] ?? [])) continue;
    }
    if (section === 'views' && field === 'definition') {
      if (normalizeViewDefinition(left[field]) === normalizeViewDefinition(right[field])) {
        record(result.normalized, section, id, 'internal-aliases', { field });
      } else {
        record(result.material, section, id, 'field', { field, local: left[field], remote: right[field] });
      }
      continue;
    }
    if (section === 'views' && field === 'options') {
      const canonicalOptions = (options = []) => options.map((option) => option
        .replace(/=on$/iu, '=true')
        .replace(/=off$/iu, '=false')).sort((a, b) => Number(a > b) - Number(a < b));
      if (JSON.stringify(canonicalOptions(left[field])) === JSON.stringify(canonicalOptions(right[field]))) {
        record(result.normalized, section, id, 'view-option-boolean', { field });
        continue;
      }
    }
    if (
      section === 'routines' &&
      field === 'definition' &&
      lineEndings(left[field]) === lineEndings(right[field])
    ) {
      record(result.normalized, section, id, 'line-endings', { field });
      continue;
    }
    record(result.material, section, id, 'field', { field, local: left[field], remote: right[field] });
  }
}

function compareSemanticNamedSection(section, local, remote, manifest, result) {
  const nameField = section === 'indexes' ? 'index_name' : 'constraint_name';
  const localRemaining = new Set(local.map((_, index) => index));
  const remoteRemaining = new Set(remote.map((_, index) => index));
  const remoteBySignature = new Map();
  for (let index = 0; index < remote.length; index += 1) {
    const signature = semanticSignature(section, remote[index]);
    const candidates = remoteBySignature.get(signature) ?? [];
    candidates.push(index);
    remoteBySignature.set(signature, candidates);
  }

  for (let localIndex = 0; localIndex < local.length; localIndex += 1) {
    const candidates = remoteBySignature.get(semanticSignature(section, local[localIndex])) ?? [];
    const remoteIndex = candidates.find((candidate) => remoteRemaining.has(candidate));
    if (remoteIndex == null) continue;
    localRemaining.delete(localIndex);
    remoteRemaining.delete(remoteIndex);
    if (local[localIndex][nameField] !== remote[remoteIndex][nameField]) {
      record(result.normalized, section,
        `${local[localIndex].schema_name}|${local[localIndex][nameField]}~${remote[remoteIndex][nameField]}`,
        'equivalent-name', { field: nameField });
    } else if (
      section === 'constraints'
      && normalizeSqlCommentsAndWhitespace(local[localIndex].definition)
        !== normalizeSqlCommentsAndWhitespace(remote[remoteIndex].definition)
    ) {
      record(result.normalized, section, KEY_BY_SECTION[section](local[localIndex]),
        'equivalent-any-array-order', { field: 'definition' });
    }
  }

  const localByName = new Map([...localRemaining].map((index) => [KEY_BY_SECTION[section](local[index]), index]));
  const remoteByName = new Map([...remoteRemaining].map((index) => [KEY_BY_SECTION[section](remote[index]), index]));
  for (const id of new Set([...localByName.keys(), ...remoteByName.keys()])) {
    const localIndex = localByName.get(id);
    const remoteIndex = remoteByName.get(id);
    const left = localIndex == null ? null : local[localIndex];
    const right = remoteIndex == null ? null : remote[remoteIndex];
    if (!left || !right) {
      if (localIndex != null) localRemaining.delete(localIndex);
      if (remoteIndex != null) remoteRemaining.delete(remoteIndex);
      classifyPresence(section, id, left, right, manifest, result);
      continue;
    }
    localRemaining.delete(localIndex);
    remoteRemaining.delete(remoteIndex);
    compareOwnedEntry(section, id, left, right, result);
  }

  for (const index of localRemaining) {
    const entry = local[index];
    classifyPresence(section, KEY_BY_SECTION[section](entry), entry, null, manifest, result);
  }
  for (const index of remoteRemaining) {
    const entry = remote[index];
    classifyPresence(section, KEY_BY_SECTION[section](entry), null, entry, manifest, result);
  }
}

function classifyPresence(section, id, left, right, manifest, result) {
  const leftOwnership = left ? ownershipForEntry(section, left, manifest) : null;
  const rightOwnership = right ? ownershipForEntry(section, right, manifest) : null;
  const ownership = leftOwnership ?? rightOwnership;
  if (leftOwnership === 'UNKNOWN' || rightOwnership === 'UNKNOWN' || leftOwnership !== rightOwnership && left && right) {
    record(result.unknown, section, id, 'ownership', { local: left ?? null, remote: right ?? null });
    return;
  }
  if (ownership === 'WASLA_OWNED') {
    record(result.material, section, id, left ? 'remote-missing' : 'remote-only', { local: left ?? null, remote: right ?? null });
  } else if (ownership) {
    record(result.external, section, id, left ? 'remote-missing' : 'remote-only', { ownership });
  }
}

export function compareWaslaCatalogs(localCatalog, remoteCatalog, manifest) {
  const result = { matches: false, material: [], normalized: [], external: [], unknown: [] };
  const sections = [...new Set([...Object.keys(localCatalog), ...Object.keys(remoteCatalog)])]
    .filter((section) => section !== 'observed_schemas')
    .sort((a, b) => Number(a > b) - Number(a < b));

  const observedSchemas = new Map();
  for (const schema of [...(localCatalog.observed_schemas ?? []), ...(remoteCatalog.observed_schemas ?? [])]) {
    observedSchemas.set(schemaOf(schema), schema);
  }
  for (const schema of observedSchemas.values()) {
    if (ownershipForEntry('schemas', schema, manifest) === 'UNKNOWN') {
      record(result.unknown, 'observed_schemas', schemaOf(schema), 'schema', {});
    }
  }

  for (const section of sections) {
    const local = localCatalog[section] ?? [];
    const remote = remoteCatalog[section] ?? [];
    if (!Array.isArray(local) || !Array.isArray(remote)) continue;
    if (section === 'indexes' || section === 'constraints') {
      compareSemanticNamedSection(section, local, remote, manifest, result);
      continue;
    }
    const key = KEY_BY_SECTION[section];
    if (!key) continue;
    const localMap = new Map(local.map((entry) => [key(entry), entry]));
    const remoteMap = new Map(remote.map((entry) => [key(entry), entry]));
    for (const id of new Set([...localMap.keys(), ...remoteMap.keys()])) {
      const left = localMap.get(id);
      const right = remoteMap.get(id);
      if (!left || !right) {
        classifyPresence(section, id, left, right, manifest, result);
        continue;
      }
      const leftOwnership = ownershipForEntry(section, left, manifest);
      const rightOwnership = ownershipForEntry(section, right, manifest);
      if (
        leftOwnership === 'UNKNOWN'
        && rightOwnership === 'UNKNOWN'
        && isPlatformRuntimePair(section, left, right, manifest)
      ) {
        if (JSON.stringify(left) !== JSON.stringify(right)) {
          record(result.external, section, id, 'field', { ownership: 'SUPABASE_MANAGED' });
        }
      } else if (leftOwnership === 'UNKNOWN' || rightOwnership === 'UNKNOWN' || leftOwnership !== rightOwnership) {
        record(result.unknown, section, id, 'ownership', { local: leftOwnership, remote: rightOwnership });
      } else if (leftOwnership === 'WASLA_OWNED') {
        compareOwnedEntry(section, id, left, right, result);
      } else if (JSON.stringify(left) !== JSON.stringify(right)) {
        record(result.external, section, id, 'field', { ownership: leftOwnership });
      }
    }
  }

  result.matches = result.material.length === 0 && result.unknown.length === 0;
  return result;
}

export function catalogComparisonOutcome(comparison) {
  const failures = [];
  if (comparison.unknown.length > 0) {
    failures.push(`Catalog contains ${comparison.unknown.length} object(s) with unknown ownership`);
  }
  if (comparison.material.length > 0) {
    failures.push(
      `Wasla-owned schema drift detected between linked remote and local baseline replay (${comparison.material.length} difference(s))`,
    );
  }
  return {
    status: comparison.unknown.length > 0
      ? 'UNVERIFIED'
      : comparison.material.length > 0
        ? 'FOUND'
        : 'NONE',
    failures,
  };
}

export function summarizeCatalogDifferences(differences) {
  const sectionCounts = new Map();
  const objectCounts = new Map();
  const grantCounts = new Map();

  for (const difference of differences) {
    sectionCounts.set(difference.section, (sectionCounts.get(difference.section) ?? 0) + 1);
    const objectKey = `${difference.section}:${difference.id}`;
    objectCounts.set(objectKey, (objectCounts.get(objectKey) ?? 0) + 1);

    if (difference.section !== 'grants') continue;
    const entry = difference.local ?? difference.remote ?? {};
    const [schemaFromId, , granteeFromId, privilegeFromId] = String(difference.id).split('|');
    const side = difference.kind === 'remote-missing'
      ? 'baseline-only'
      : difference.kind === 'remote-only'
        ? 'remote-only'
        : 'semantic-difference';
    const group = {
      schema: entry.schema_name ?? schemaFromId ?? 'unknown',
      grantee: entry.grantee ?? granteeFromId ?? 'unknown',
      privilege: entry.privilege_type ?? privilegeFromId ?? 'unknown',
      side,
    };
    const key = [group.schema, group.grantee, group.privilege, group.side].join('|');
    grantCounts.set(key, { ...group, count: (grantCounts.get(key)?.count ?? 0) + 1 });
  }

  return {
    bySection: Object.fromEntries([...sectionCounts.entries()].sort(([left], [right]) => left.localeCompare(right))),
    topObjects: [...objectCounts.entries()]
      .map(([object, count]) => ({ object, count }))
      .sort((left, right) => right.count - left.count || left.object.localeCompare(right.object)),
    grants: [...grantCounts.values()].sort((left, right) =>
      left.schema.localeCompare(right.schema)
      || left.grantee.localeCompare(right.grantee)
      || left.privilege.localeCompare(right.privilege)
      || left.side.localeCompare(right.side)),
  };
}
