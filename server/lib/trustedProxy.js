// Only configure this when the app is reachable exclusively through that many trusted proxies.
// The closest proxy must overwrite or append X-Forwarded-For; never trust the entire chain.
export function trustedProxyHops(value) {
  if (value === undefined || value === '') return 0;
  if (!/^(0|[1-9]\d*)$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error('TRUSTED_PROXY_HOPS must be a non-negative integer');
  }
  return Number(value);
}
