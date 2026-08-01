module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { telegramWebhookHandler } = await import('../server/lib/handlers.js');
  return telegramWebhookHandler(req, res);
};
