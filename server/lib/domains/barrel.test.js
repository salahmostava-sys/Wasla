import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HANDLERS = path.join(HERE, '..', 'handlers.js');

// handlers.js used to be a single 1,415-line module spanning five unrelated
// bounded contexts (salary, telegram, admin users, Groq chat, AI analytics).
// Splitting it into ./domains/* only stays split if something enforces it —
// these two tests are that something.

test('handlers.js re-exports exactly the public handler surface', async () => {
  const actual = Object.keys(await import('../handlers.js')).sort();

  // Every api/*.js shim and server/index.js resolves a name from this list.
  // Removing one breaks a route; adding one here without a shim is dead code.
  const expected = [
    'adminUpdateUserHandler',
    'aiAnalyticsHandler',
    'aiChatHandler',
    'dataGatewayHandler',
    'executeTelegramBroadcast',
    'groqChatHandler',
    'readTelegramAudience',
    'salaryEngineHandler',
    'telegramHandler',
    'telegramOperationsAlertsHandler',
    'telegramRiderAlertsHandler',
    'telegramWebhookHandler',
  ];

  assert.deepEqual(actual, expected,
    'handlers.js export surface changed. Update the api/*.js shims and this list together.');
});

test('handlers.js stays a barrel and grows no logic of its own', () => {
  const src = readFileSync(HANDLERS, 'utf8');
  const code = src
    .replaceAll(/\/\*[\s\S]*?\*\//g, '')   // block comments
    .replaceAll(/^\s*\/\/.*$/gm, '')       // line comments
    .split('\n')
    .filter((line) => line.trim())
    .join('\n');

  for (const line of code.split('\n')) {
    assert.match(line.trim(), /^(export\s*\{|\}\s*from\s*'\.\/|export\s*\{[^}]*\}\s*from|[\w,]+,?|'[^']+';)/,
      `handlers.js should only contain re-exports, found: ${line.trim()}`);
  }

  assert.doesNotMatch(code, /\bfunction\b/,
    'a function was declared in handlers.js — implementations belong in ./domains/*.js');
  assert.doesNotMatch(code, /\brequire\s*\(/,
    'handlers.js pulled in a dependency — it should only re-export from ./domains/*.js');
});
