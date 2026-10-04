// A 3 MiB PDF becomes 4 MiB of base64. Leave bounded room for JSON metadata
// below Vercel's 4.5 MB function payload ceiling.
const MAX_SLIP_BYTES = 3 * 1024 * 1024;
const MAX_SLIP_BASE64_LENGTH = 4 * Math.ceil(MAX_SLIP_BYTES / 3);
const TELEGRAM_BODY_LIMIT = MAX_SLIP_BASE64_LENGTH + 16 * 1024;

function getRequestBodyLimit(path) {
  if (path === '/api/telegram') return TELEGRAM_BODY_LIMIT;
  if (['/api/groq-chat', '/api/ai-chat', '/api/ai-analytics', '/api/data'].includes(path)) {
    return 2 * 1024 * 1024;
  }
  return 256 * 1024;
}

module.exports = { getRequestBodyLimit, MAX_SLIP_BYTES, MAX_SLIP_BASE64_LENGTH };
