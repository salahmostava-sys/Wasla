import assert from 'node:assert/strict';
import test from 'node:test';
import { readTelegramSettings, readTelegramSettingsWithSchema } from './telegramSettings.js';

function settingsClient(responses) {
  const selected = [];
  return {
    selected,
    from(table) {
      assert.equal(table, 'telegram_settings');
      return {
        select(columns) {
          selected.push(columns);
          return {
            order() {
              return {
                limit() {
                  return {
                    async maybeSingle() {
                      return responses[selected.length - 1];
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  };
}

for (const code of ['PGRST204', '42703']) {
  test(`settings fall back to an older column set for ${code}`, async () => {
    const client = settingsClient([
      { data: null, error: { code, message: 'a configured column is unavailable' } },
      { data: { id: 'settings-1', bot_token: 'legacy-token' }, error: null },
    ]);
    const settings = await readTelegramSettings(client);
    assert.equal(client.selected.length, 2);
    assert.equal(settings.bot_token, 'legacy-token');
    assert.equal(settings.operations_bot_token, null);
    assert.equal(settings.executive_bot_token, null);
  });
}

for (const [name, error] of [
  ['permission', { code: '42501', message: 'permission denied' }],
  ['authentication', { code: 'PGRST301', message: 'JWT expired' }],
  ['network', { message: 'fetch failed' }],
  ['generic database', { code: 'XX000', message: 'database failed' }],
]) {
  test(`${name} settings errors fail immediately`, async () => {
    const client = settingsClient([{ data: null, error }]);
    await assert.rejects(
      () => readTelegramSettings(client),
      (caught) => caught.code === error.code && caught.message === error.message,
    );
    assert.equal(client.selected.length, 1, 'must not retry a non-schema failure');
  });
}

test('a non-column error on a fallback query stops the ladder', async () => {
  const client = settingsClient([
    { data: null, error: { code: 'PGRST204', message: 'new column missing' } },
    { data: null, error: { code: '42501', message: 'permission denied' } },
  ]);
  await assert.rejects(() => readTelegramSettings(client), { code: '42501' });
  assert.equal(client.selected.length, 2);
});


/**
 * Schema reporting for the management UI.
 *
 * The UI has to distinguish three things that all look like "nothing here": the
 * migration is not applied, the column is applied but empty, and the read failed. This
 * flag is what separates the first from the second — and the tests below pin that it
 * can never be produced by the third, because reporting an outage as "the migration is
 * pending" sends an operator to run a migration that was never the problem.
 */
test('the widest column set reports the multi-bot columns as available', async () => {
  const client = settingsClient([
    { data: { id: 'settings-1', bot_token: 'token', operations_bot_token: null }, error: null },
  ]);
  const { settings, multiBotColumnsAvailable } = await readTelegramSettingsWithSchema(client);
  assert.equal(client.selected.length, 1);
  assert.equal(multiBotColumnsAvailable, true);
  assert.equal(settings.bot_token, 'token');
});

for (const code of ['PGRST204', '42703']) {
  test(`falling back past the multi-bot columns reports them unavailable for ${code}`, async () => {
    const client = settingsClient([
      { data: null, error: { code, message: 'a configured column is unavailable' } },
      { data: { id: 'settings-1', bot_token: 'legacy-token' }, error: null },
    ]);
    const { settings, multiBotColumnsAvailable } = await readTelegramSettingsWithSchema(client);
    assert.equal(multiBotColumnsAvailable, false);
    // The rider credential predates the migration, so it is still readable and must not
    // be degraded by the pending state.
    assert.equal(settings.bot_token, 'legacy-token');
    assert.equal(settings.operations_bot_token, null);
  });
}

test('an empty settings table is available-but-empty, not migration-pending', async () => {
  const client = settingsClient([{ data: null, error: null }]);
  const { settings, multiBotColumnsAvailable } = await readTelegramSettingsWithSchema(client);
  assert.equal(settings, null);
  assert.equal(multiBotColumnsAvailable, true);
});

for (const [name, error] of [
  ['permission', { code: '42501', message: 'permission denied' }],
  ['authentication', { code: 'PGRST301', message: 'JWT expired' }],
  ['network', { message: 'fetch failed' }],
]) {
  test(`a ${name} failure throws instead of reporting a pending migration`, async () => {
    const client = settingsClient([{ data: null, error }]);
    await assert.rejects(
      () => readTelegramSettingsWithSchema(client),
      (caught) => caught.message === error.message,
    );
  });
}

test('readTelegramSettings keeps its original shape for every existing caller', async () => {
  const client = settingsClient([
    { data: { id: 'settings-1', bot_token: 'token' }, error: null },
  ]);
  const settings = await readTelegramSettings(client);
  // A row, not a wrapper: the webhook, the alerts cron and the delivery paths all read
  // properties straight off this value.
  assert.equal(settings.bot_token, 'token');
  assert.equal('multiBotColumnsAvailable' in settings, false);
});
