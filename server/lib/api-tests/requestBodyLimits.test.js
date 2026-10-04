import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import express from 'express';
const require = createRequire(import.meta.url);
const { getRequestBodyLimit, MAX_SLIP_BYTES, MAX_SLIP_BASE64_LENGTH } = require('../../../api/_requestBodyLimits.js');

test('a normal PDF fits the Telegram parser while unrelated routes remain bounded', async () => {
  const app = express();
  app.use((req, res, next) => express.json({ limit: getRequestBodyLimit(req.path) })(req, res, next));
  app.post('/api/telegram', (req, res) => res.json({
    action: req.body.action,
    decodedBytes: Buffer.from(req.body.pdf_base64, 'base64').length,
  }));
  app.post('/api/admin', (_req, res) => res.json({ accepted: true }));
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: 'rejected' }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = { 'content-type': 'application/json' };
  try {
    const pdf = Buffer.alloc(MAX_SLIP_BYTES);
    pdf.write('%PDF-1.4');
    const payload = JSON.stringify({
      action: 'salary_slip_upload',
      employee_id: 'b1111111-1111-4111-8111-000000000001',
      month_year: '2026-10',
      pdf_base64: pdf.toString('base64'),
    });
    assert.equal(pdf.toString('base64').length, MAX_SLIP_BASE64_LENGTH);
    assert.ok(Buffer.byteLength(payload) < getRequestBodyLimit('/api/telegram'));
    assert.ok(getRequestBodyLimit('/api/telegram') < 4_500_000);
    const accepted = await fetch(base + '/api/telegram', { method: 'POST', headers, body: payload });
    assert.equal(accepted.status, 200);
    assert.equal((await accepted.json()).decodedBytes, MAX_SLIP_BYTES);
    const denied = await fetch(base + '/api/admin', { method: 'POST', headers, body: payload });
    assert.equal(denied.status, 413);
    const oversized = await fetch(base + '/api/telegram', {
      method: 'POST', headers,
      body: JSON.stringify({ pdf_base64: 'A'.repeat(getRequestBodyLimit('/api/telegram')) }),
    });
    assert.equal(oversized.status, 413);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
