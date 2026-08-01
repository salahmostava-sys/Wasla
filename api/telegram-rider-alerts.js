module.exports = async function handler(req, res) {
  const { telegramRiderAlertsHandler } = await import('../server/lib/handlers.js');
  return telegramRiderAlertsHandler(req, res);
};
