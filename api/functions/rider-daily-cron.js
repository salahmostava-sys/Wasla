/**
 * Scheduled rider daily notification run.
 *
 * Intentionally does NOT go through ensurePostRequest: Vercel Cron issues a GET,
 * and no CORS headers are set because this is a server-to-server endpoint with no
 * browser caller. Authorization is the CRON_SECRET bearer token, checked inside
 * riderDailyCronHandler.
 */
module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { riderDailyCronHandler } = await import('../../server/lib/handlers.js');
  return riderDailyCronHandler(req, res);
};
