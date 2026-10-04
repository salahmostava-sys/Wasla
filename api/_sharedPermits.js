// Reservations count against the database quota before local use. Unused credits
// expire with that window and are never refunded or shared between runtimes.
function createSharedPermits({ reserve, now = Date.now, maxKeys = 10_000 } = {}) {
  const clients = new Map();
  let lastSweep = -Infinity;

  function clientWindow(subject, time) {
    if (time - lastSweep >= 10_000) {
      for (const [key, window] of clients) {
        if (!window.pending && window.expiresAt <= time) clients.delete(key);
      }
      lastSweep = time;
    }
    if (!clients.has(subject)) {
      if (clients.size >= maxKeys) return null;
      clients.set(subject, { credits: 0, expiresAt: 0, denied: null, pending: null });
    }
    return clients.get(subject);
  }

  function refill(subject, window) {
    window.pending ??= reserve(subject).then((reservation) => {
      const reset = Date.parse(reservation?.reset_at);
      window.credits = 0;
      window.denied = null;
      window.expiresAt = Number.isFinite(reset) ? reset : now() + 1000;
      if (reservation?.allowed === false) { window.denied = reservation; return reservation; }
      if (reservation?.allowed === true && reset > now() &&
          Number.isInteger(reservation.permits) && reservation.permits >= 1 && reservation.permits <= 5) {
        window.credits = reservation.permits;
        return reservation;
      }
      return null;
    }).finally(() => { window.pending = null; });
    return window.pending;
  }

  return async function takePermit(subject, signal) {
    const window = clientWindow(subject, now());
    if (!window) return null;
    for (;;) {
      if (signal?.aborted) return null;
      if (window.expiresAt > now()) {
        if (window.denied) return window.denied;
        if (window.credits > 0) {
          window.credits--;
          return { allowed: true, reset_at: new Date(window.expiresAt).toISOString() };
        }
      }
      const reservation = await refill(subject, window);
      if (signal?.aborted) return null;
      if (!reservation) return null;
      if (reservation.allowed === false) return reservation;
    }
  };
}

module.exports = { createSharedPermits };
