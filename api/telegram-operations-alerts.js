module.exports = async function handler(req, res) {
  const { telegramOperationsAlertsHandler } = await import('../server/lib/handlers.js');
  return telegramOperationsAlertsHandler(req, res);
};
