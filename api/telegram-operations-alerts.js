module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { enforceEarlyRequest } = require('./_lib');
  if (!await enforceEarlyRequest(req, res)) return;
  const { telegramOperationsAlertsHandler } = await import('../server/lib/handlers.js');
  return telegramOperationsAlertsHandler(req, res);
};
