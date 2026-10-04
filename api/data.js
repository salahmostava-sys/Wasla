const { setCors } = require('./_lib');

module.exports = async function handler(req, res) {
  if (!setCors(req, res)) return;
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PATCH, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, apikey, Prefer, Range, Range-Unit, Accept-Profile, Content-Profile');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Range-Unit, Preference-Applied, Retry-After');
  if (req.method === 'OPTIONS') return res.status(204).end();
  const { dataGatewayHandler } = await import('../server/lib/handlers.js');
  return dataGatewayHandler(req, res);
};
