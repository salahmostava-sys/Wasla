import assert from 'node:assert/strict';
import test from 'node:test';
import { readTelegramSettings } from './telegramSettings.js';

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
