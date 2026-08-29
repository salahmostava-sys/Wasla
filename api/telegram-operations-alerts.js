module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { telegramOperationsAlertsHandler } = await import('../server/lib/handlers.js');
  return telegramOperationsAlertsHandler(req, res);
};
