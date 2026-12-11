const TAB_SESSION_WAIT_MS = 350;

type SessionMessage =
  | { type: 'request'; id: string }
  | { type: 'response'; id: string; value: string }
  | { type: 'update'; value: string }
  | { type: 'logout' };

type PendingRequest = {
  id: string;
  resolve: (value: string | null) => void;
  timeout: ReturnType<typeof setTimeout>;
};

/** Share the active session only between open tabs on the same origin. */
export function createTabSessionStorage(storage: Storage, sessionKey: string, channel?: BroadcastChannel) {
  let pending: PendingRequest | undefined;
  let pendingValue: Promise<string | null> | undefined;
  let requested = false;

  function finish(value: string | null) {
    if (!pending) return;
    clearTimeout(pending.timeout);
    const { resolve } = pending;
    pending = undefined;
    pendingValue = undefined;
    resolve(value);
  }

  channel?.addEventListener('message', ({ data }: MessageEvent<SessionMessage>) => {
    if (!data || typeof data !== 'object') return;
    switch (data.type) {
      case 'request': {
        const value = storage.getItem(sessionKey);
        if (value) channel.postMessage({ type: 'response', id: data.id, value } satisfies SessionMessage);
        break;
      }
      case 'response':
        if (!pending || pending.id !== data.id || typeof data.value !== 'string') break;
        storage.setItem(sessionKey, data.value);
        finish(data.value);
        break;
      case 'update':
        if (typeof data.value !== 'string' || (!pending && !storage.getItem(sessionKey))) break;
        storage.setItem(sessionKey, data.value);
        finish(data.value);
        break;
      case 'logout':
        requested = true;
        storage.removeItem(sessionKey);
        finish(null);
        break;
    }
  });

  return {
    getItem(key: string) {
      const value = storage.getItem(key);
      if (key !== sessionKey || value || !channel) return value;
      if (pendingValue) return pendingValue;
      if (requested) return null;
      requested = true;
      const id = globalThis.crypto.getRandomValues(new Uint32Array(4)).join('-');
      pendingValue = new Promise<string | null>((resolve) => {
        pending = { id, resolve, timeout: setTimeout(() => finish(null), TAB_SESSION_WAIT_MS) };
      });
      channel.postMessage({ type: 'request', id } satisfies SessionMessage);
      return pendingValue;
    },
    setItem(key: string, value: string) {
      storage.setItem(key, value);
      if (key === sessionKey) channel?.postMessage({ type: 'update', value } satisfies SessionMessage);
    },
    removeItem(key: string) {
      const hadSession = key === sessionKey && Boolean(storage.getItem(key));
      storage.removeItem(key);
      if (hadSession) channel?.postMessage({ type: 'logout' } satisfies SessionMessage);
    },
  };
}

export function openTabSessionChannel(sessionKey: string): BroadcastChannel | undefined {
  try {
    return new window.BroadcastChannel(sessionKey + '-wasla-tabs');
  } catch {
    return undefined;
  }
}
