import { createRequire } from 'node:module';
import { beginRequest } from './shared.js';
const require = createRequire(import.meta.url);
const { SUPABASE_URL, SUPABASE_ANON_KEY, enforceEarlyRequest,
  getDataGatewayHeaders, ensureDataGatewayReady, getErrorMessage, logError } = require('../../../api/_lib.js');

const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const METHODS = new Set(['GET', 'HEAD', 'POST', 'PATCH', 'PUT', 'DELETE']);
const FORWARD_HEADERS = ['accept', 'content-type', 'prefer', 'range', 'range-unit', 'accept-profile', 'content-profile'];
const RESPONSE_HEADERS = ['content-type', 'content-range', 'range-unit', 'preference-applied', 'retry-after'];

function dataTarget(req) {
  const path = new URL(req.url, 'https://gateway.local').searchParams.get('path');
  if (!path || path.length > 64 * 1024) return null;
  const resource = path.split('?')[0];
  if (!/^\/rest\/v1\/(?:rpc\/)?[a-zA-Z_][a-zA-Z0-9_]*$/.test(resource)) return null;
  const target = new URL(SUPABASE_URL);
  target.pathname = resource;
  target.search = path.includes('?') ? path.slice(path.indexOf('?')) : '';
  return target;
}

function callerHeaders(req) {
  const headers = { Authorization: req.headers.authorization, apikey: SUPABASE_ANON_KEY, ...getDataGatewayHeaders() };
  for (const name of FORWARD_HEADERS) {
    if (typeof req.headers[name] === 'string') headers[name] = req.headers[name];
  }
  return headers;
}

async function boundedResponse(response) {
  if (Number(response.headers.get('content-length')) > MAX_RESPONSE_BYTES) throw new Error('Response too large');
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return Buffer.concat(chunks, bytes);
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) throw new Error('Response too large');
      chunks.push(Buffer.from(value));
    }
  } finally {
    await reader.cancel();
  }
}

export async function dataGatewayHandler(req, res) {
  const requestId = beginRequest(res);
  if (!METHODS.has(req.method)) return res.status(405).json({ error: 'Method not allowed' });
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return res.status(503).json({ error: 'Data service is not configured' });
  const target = dataTarget(req);
  if (!target) return res.status(400).json({ error: 'Invalid data API path' });
  const authorization = req.headers.authorization;
  if (typeof authorization !== 'string' || !authorization.startsWith('Bearer ') || authorization.length > 8192) {
    return res.status(401).json({ error: 'Authorization required' });
  }
  if (!await enforceEarlyRequest(req, res)) return;
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), 30_000);
  const disconnect = () => { if (!res.writableEnded) controller.abort(); };
  res.once?.('close', disconnect);
  try {
    await ensureDataGatewayReady();
    const upstream = await fetch(target, {
      method: req.method,
      headers: callerHeaders(req),
      body: ['GET', 'HEAD'].includes(req.method) ? undefined :
        (typeof req.body === 'string' || Buffer.isBuffer(req.body) ? req.body : JSON.stringify(req.body)),
      signal: controller.signal,
      redirect: 'error',
    });
    const body = await boundedResponse(upstream);
    for (const name of RESPONSE_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) res.setHeader(name, value);
    }
    res.setHeader('Cache-Control', 'no-store');
    res.status(upstream.status).send(body);
  } catch (error) {
    logError('Data gateway upstream request failed', {
      request_id: requestId,
      method: req.method,
      error: getErrorMessage(error),
    });
    if (res.destroyed || res.writableEnded) return;
    const status = error.message === 'Response too large' ? 502 : controller.signal.aborted ? 504 : 503;
    res.status(status).json({ error: 'Data service temporarily unavailable' });
  } finally {
    controller.abort();
    clearTimeout(deadline);
    res.removeListener?.('close', disconnect);
  }
}
