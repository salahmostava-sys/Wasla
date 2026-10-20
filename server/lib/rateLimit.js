import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { logError } = require('../../api/_lib.js');

export async function checkRateLimit(supabaseClient, options) {
  const { subject, action, limit, windowSeconds } = options;
  const { data: rateRows, error } = await supabaseClient.rpc('enforce_rate_limit', {
    p_key: `${action}_${subject}`,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    logError('Rate limit check failed — denying request (fail-closed)', {
      error: error.message,
      action,
      subject,
    });
    return { allowed: false, remaining: 0 };
  }
  if (!rateRows?.[0]) {
    logError('Rate limit check returned no rows — denying request (fail-closed)', { action, subject });
    return { allowed: false, remaining: 0 };
  }
  return rateRows[0];
}
