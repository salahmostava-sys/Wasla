import assert from 'node:assert/strict';
import test from 'node:test';

import {
  restoreBackupArtifacts,
  waitForPostgres,
} from './validate-backup-restore.mjs';

const FINAL_STARTUP_LOG = [
  'database system is ready to accept connections',
  'database system is ready to accept connections',
].join('\n');

function commandResult(overrides = {}) {
  return { status: 0, stdout: '', stderr: '', ...overrides };
}

test('pg_isready failure waits before restore readiness succeeds', () => {
  let readinessCalls = 0;
  let logCalls = 0;

  waitForPostgres('restore-container', {
    runCommand(_binary, args) {
      if (args[0] === 'exec') {
        readinessCalls += 1;
        return commandResult({ status: readinessCalls === 1 ? 1 : 0 });
      }
      logCalls += 1;
      return commandResult({ stdout: FINAL_STARTUP_LOG });
    },
    sleepFn() {},
    maxAttempts: 2,
  });

  assert.equal(readinessCalls, 2);
  assert.equal(logCalls, 2);
});

test('pg_isready success without final startup log keeps waiting', () => {
  let readinessCalls = 0;

  waitForPostgres('restore-container', {
    runCommand(_binary, args) {
      if (args[0] === 'exec') {
        readinessCalls += 1;
        return commandResult();
      }
      return commandResult({ stdout: readinessCalls >= 2 ? FINAL_STARTUP_LOG : 'temporary init server' });
    },
    sleepFn() {},
    maxAttempts: 3,
  });

  assert.equal(readinessCalls, 2);
});

test('pg_isready plus final startup log proceeds immediately', () => {
  let readinessCalls = 0;
  let logCalls = 0;

  waitForPostgres('restore-container', {
    runCommand(_binary, args) {
      if (args[0] === 'exec') {
        readinessCalls += 1;
        return commandResult();
      }
      logCalls += 1;
      return commandResult({ stdout: FINAL_STARTUP_LOG });
    },
    sleepFn() {},
    maxAttempts: 1,
  });

  assert.equal(readinessCalls, 1);
  assert.equal(logCalls, 1);
});

test('early readiness and restart cannot start restore SQL before stable startup', () => {
  const events = [];
  let readinessCalls = 0;
  let containerStartArgs;
  let restoreSqlArgs;
  const runCommand = (_binary, args) => {
    if (args[0] === 'exec') {
      readinessCalls += 1;
      events.push(`pg_isready:${readinessCalls}`);
      return commandResult({ status: readinessCalls === 2 ? 1 : 0 });
    }
    events.push(`logs:${readinessCalls}`);
    return commandResult({ stdout: readinessCalls >= 3 ? FINAL_STARTUP_LOG : 'temporary init server' });
  };
  const runDocker = (args) => {
    if (args[0] === 'run') {
      containerStartArgs = args;
      events.push('container-start');
      return 'container-id';
    }
    if (args[0] === 'rm') {
      events.push('cleanup');
      return '';
    }
    if (args[0] === 'exec' && args.includes('-i')) {
      restoreSqlArgs = args;
      events.push('restore-sql');
      return '';
    }
    events.push('row-count');
    return '1\n';
  };

  const result = restoreBackupArtifacts({
    artifactFiles: [{ path: '.backups/schema.sql', content: Buffer.from('CREATE TABLE public.items(id integer);') }],
    affectedRelations: ['public.items'],
    dependencies: {
      docker: runDocker,
      waitForPostgres: (containerName) => waitForPostgres(containerName, {
        runCommand,
        sleepFn() {},
        maxAttempts: 3,
      }),
    },
  });

  assert.deepEqual(result.restoredRelations, [{ relation: 'public.items', rowCount: 1 }]);
  assert.equal(containerStartArgs[containerStartArgs.indexOf('--network') + 1], 'none');
  const passwordEnvPrefix = 'POSTGRES_PASSWORD=';
  const passwordEnvArg = containerStartArgs.find((arg) => arg.startsWith(passwordEnvPrefix));
  assert.match(passwordEnvArg.slice(passwordEnvPrefix.length), /^[0-9a-f]{48}$/u);
  assert.ok(restoreSqlArgs.includes('ON_ERROR_STOP=1'));
  assert.ok(events.indexOf('restore-sql') > events.indexOf('pg_isready:3'));
  assert.equal(events.at(-1), 'cleanup');
});

test('readiness timeout fails closed', () => {
  assert.throws(() => waitForPostgres('restore-container', {
    runCommand(_binary, args) {
      return args[0] === 'exec' ? commandResult({ status: 1 }) : commandResult();
    },
    sleepFn() {},
    maxAttempts: 3,
  }), /within 30 seconds/iu);
});

test('restore SQL errors still fail and always clean up the disposable container', () => {
  let cleanupCalls = 0;
  const runDocker = (args) => {
    if (args[0] === 'run') return 'container-id';
    if (args[0] === 'rm') {
      cleanupCalls += 1;
      return '';
    }
    if (args[0] === 'exec' && args.includes('-i')) throw new Error('restore SQL failed');
    return '0\n';
  };

  assert.throws(() => restoreBackupArtifacts({
    artifactFiles: [{ path: '.backups/data.sql', content: Buffer.from('INVALID SQL') }],
    affectedRelations: ['public.items'],
    dependencies: {
      docker: runDocker,
      waitForPostgres() {},
    },
  }), /restore SQL failed/iu);
  assert.equal(cleanupCalls, 1);
});
