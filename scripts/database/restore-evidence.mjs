import { createHmac, timingSafeEqual } from 'node:crypto';

export const RESTORE_SCHEMA_VERSION = 2;
export const RESTORE_WORKFLOW = 'scripts/database/validate-backup-restore.mjs';

const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

function canonicalJson(jsonValue) {
  if (Array.isArray(jsonValue)) return `[${jsonValue.map(canonicalJson).join(',')}]`;
  if (jsonValue && typeof jsonValue === 'object') {
    const properties = Object.keys(jsonValue)
      .sort((left, right) => left.localeCompare(right))
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(jsonValue[key])}`);
    return `{${properties.join(',')}}`;
  }
  return JSON.stringify(jsonValue);
}

export function restoreKeyPath(runId) {
  if (!RUN_ID.test(String(runId ?? ''))) {
    throw new Error('Restore-validation runId is not a valid UUID.');
  }
  return `.backups/.restore-validation-keys/${runId}.key`;
}

export function restoreArtifactSignature(artifact, secret) {
  const unsignedArtifact = { ...artifact };
  delete unsignedArtifact.signature;
  return createHmac('sha256', secret).update(canonicalJson(unsignedArtifact)).digest('hex');
}

export function restoreSignatureMatches(artifact, secret) {
  if (!/^[0-9a-f]{64}$/iu.test(String(artifact.signature ?? ''))) return false;
  const expected = Buffer.from(restoreArtifactSignature(artifact, secret), 'hex');
  const supplied = Buffer.from(artifact.signature, 'hex');
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}
