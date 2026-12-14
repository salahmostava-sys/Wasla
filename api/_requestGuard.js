const { isIP } = require('node:net');
const { createHash } = require('node:crypto');
const { ipKeyGenerator } = require('express-rate-limit');

function trustedHopCount(hops) {
  if (hops === undefined || hops === '') return 0;
  if (!/^(0|[1-9]\d*)$/.test(hops) || !Number.isSafeInteger(Number(hops))) {
    throw new Error('TRUSTED_PROXY_HOPS must be a non-negative integer');
  }
  return Number(hops);
}

function parseForwardedChain(req) {
  // Vercel replaces X-Forwarded-For; other hosts trust only configured hops
  // counting from the socket, never an attacker-controlled leftmost prefix.
  return String(req.headers?.['x-forwarded-for'] || '')
    .split(',')
    .map(ip => ip.trim())
    .filter(Boolean);
}

function forwardedAddress(req, onVercel, count) {
  const forwarded = parseForwardedChain(req);
  if (onVercel) return forwarded[0] || '';
  if (count > 0 && forwarded.length > 0) return forwarded[Math.max(0, forwarded.length - count)];
  return null;
}

function getClientIp(req, onVercel = process.env.VERCEL === '1', hops = process.env.TRUSTED_PROXY_HOPS) {
  const candidate = forwardedAddress(req, onVercel, trustedHopCount(hops)) ?? String(req.socket?.remoteAddress || '');
  const normalized = candidate.startsWith('::ffff:') ? candidate.slice(7) : candidate;
  return isIP(normalized) ? normalized : 'unknown';
}

function rejectRequest(res, status, retrySeconds) {
  res.setHeader('Retry-After', String(Math.max(1, retrySeconds)));
  res.setHeader('Cache-Control', 'no-store');
  res.status(status).json({ error: status === 429 ? 'Too many requests. Please try again later.' : 'Service busy. Please try again later.' });
  return false;
}

async function checkWithDeadline(checkSharedLimit, subject, controller, timeoutMs) {
  let deadline;
  try {
    const timeout = new Promise((_, reject) => {
      deadline = setTimeout(() => { controller.abort(); reject(new Error('Limiter deadline')); }, timeoutMs);
    });
    return await Promise.race([checkSharedLimit(subject, controller.signal), timeout]);
  } finally {
    clearTimeout(deadline);
  }
}

function cacheRejection(window, limit, time) {
  const reset = Date.parse(limit?.reset_at);
  window.blockedStatus = limit?.allowed === false ? 429 : 503;
  window.blockedUntil = Number.isFinite(reset) ? Math.max(time + 1000, reset) :
    time + (window.blockedStatus === 429 ? 60_000 : 5000);
}

function createRequestGuard({ checkSharedLimit, now = Date.now, burstLimit = 120,
  maxKeys = 10_000, maxConcurrent = 32, sharedTimeoutMs = 3000 } = {}) {
  const windows = new Map();
  const accepted = new WeakSet();
  let inFlight = 0;
  let lastSweep = -Infinity;

  function burstWindow(ip, time) {
    if (time - lastSweep >= 10_000) {
      for (const [key, window] of windows) {
        if (Math.max(window.expiresAt, window.blockedUntil) <= time) windows.delete(key);
      }
      lastSweep = time;
    }
    let window = windows.get(ip);
    if (!window) {
      if (windows.size >= maxKeys) return null;
      window = { count: 0, expiresAt: time + 10_000, blockedUntil: 0, blockedStatus: 429 };
      windows.set(ip, window);
    }
    if (window.expiresAt <= time) {
      window.count = 0;
      window.expiresAt = time + 10_000;
    }
    return window;
  }

  function trackResponse(res) {
    inFlight++;
    const controller = new AbortController();
    let disconnected = false;
    let checking = true;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      inFlight--;
    };
    const disconnect = () => {
      disconnected = true;
      controller.abort();
      // Keep pending limiter work counted until it settles or times out.
      if (!checking) release();
    };
    res.once?.('finish', release);
    res.once?.('close', disconnect);
    return {
      controller, release, isDisconnected: () => disconnected,
      completeCheck() { checking = false; if (disconnected) release(); },
    };
  }

  return async function guard(req, res) {
    if (accepted.has(req)) return true;
    const time = now();
    const ip = ipKeyGenerator(getClientIp(req));
    const window = burstWindow(ip, time);
    if (!window || inFlight >= maxConcurrent) return rejectRequest(res, 503, 10);
    if (window.blockedUntil > time) {
      return rejectRequest(res, window.blockedStatus, Math.ceil((window.blockedUntil - time) / 1000));
    }
    if (window.count >= burstLimit) return rejectRequest(res, 429, Math.ceil((window.expiresAt - time) / 1000));
    window.count++;
    const lease = trackResponse(res);
    let permit = null;
    try {
      const subject = createHash('sha256').update(ip).digest('hex');
      permit = await checkWithDeadline(checkSharedLimit, subject, lease.controller, sharedTimeoutMs);
    } catch {
      // A timeout or unavailable shared store must never grant a permit.
    } finally {
      lease.completeCheck();
    }
    if (lease.isDisconnected()) return false;
    if (permit?.allowed === true) { accepted.add(req); return true; }
    cacheRejection(window, permit, time);
    lease.release();
    return rejectRequest(res, window.blockedStatus, Math.ceil((window.blockedUntil - time) / 1000));
  };
}

module.exports = { createRequestGuard, getClientIp };
