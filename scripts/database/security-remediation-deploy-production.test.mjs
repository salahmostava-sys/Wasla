import assert from 'node:assert/strict';
import test from 'node:test';

import { runSecurityRemediationProductionDeployment } from './security-remediation-deploy-production.mjs';

// The wrapper must remain a thin delegation layer. A deliberately blocked fake
// runtime proves it uses the standard deployment orchestrator rather than
// issuing a raw Supabase push itself.
test('security remediation deploy wrapper remains governed by standard deployment orchestration', async () => {
  const fakePolicy = {
    productionProjectRef: 'plxpehtkabmfkdlgjyin',
    immutableThrough: '20260829151100',
    migrationsDirectory: 'supabase/migrations',
    approvedHistoricalDriftBaseline: 'supabase/baseline/production-drift-baseline.json',
  };

  const result = await runSecurityRemediationProductionDeployment({
    repoRoot: process.cwd(),
    env: {},
    deps: {
      loadPolicy: () => fakePolicy,
      readLinkedProjectRef: () => 'plxpehtkabmfkdlgjyin',
      readHeadSha: () => '8'.repeat(40),
      runSupabase: () => ({ ok: false, output: 'must not reach raw push in this blocked fixture' }),
    },
  });

  assert.equal(result.exitCode, 1);
  assert.equal(result.report.deployment.pushAttempted, false);
});
