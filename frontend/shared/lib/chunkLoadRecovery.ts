import { toCellText } from './text';

/** بعد نشر نسخة جديدة قد يطلب المتصفح chunk قديمًا — إعادة تحميل الصفحة تجلب `index.html` وأسماء الملفات الصحيحة. */

const RELOAD_TS_KEY = '__chunk_reload_ts__';

function reasonToString(reason: unknown): string {
  if (reason instanceof Error) {
    return `${reason.message} ${reason.stack ?? ''}`;
  }
  if (reason && typeof reason === 'object' && 'message' in reason) {
    return toCellText((reason as { message?: unknown }).message);
  }
  return toCellText(reason);
}

export function isLikelyStaleChunkError(message: string): boolean {
  const m = message.toLowerCase();
  return (
    m.includes('failed to fetch dynamically imported module') ||
    m.includes('dynamically imported module') ||
    m.includes('chunkloaderror') ||
    m.includes('loading chunk') ||
    m.includes('importing a module script failed') ||
    m.includes('error loading dynamically imported module') ||
    m.includes('failed to load module script') ||
    m.includes('expected a javascript-or-wasm module script') ||
    m.includes('mime type of "text/html"') ||
    m.includes("mime type of 'text/html'") ||
    m.includes('strict mime type checking')
  );
}

export function isLikelyStaleChunkReason(reason: unknown): boolean {
  return isLikelyStaleChunkError(reasonToString(reason));
}

/**
 * يعيد تحميل الصفحة مرة واحدة خلال نافذة زمنية قصيرة لتفادي حلقة لا نهائية عند فشل دائم.
 * يعيد `true` إذا بدأ التحميل.
 */
export function reloadOnceForStaleChunk(): boolean {
  const now = Date.now();
  try {
    const last = sessionStorage.getItem(RELOAD_TS_KEY);
    if (last && now - Number(last) < 8000) {
      return false;
    }
    sessionStorage.setItem(RELOAD_TS_KEY, String(now));
  } catch {
    /* ignore */
  }
  globalThis.location.reload();
  return true;
}

/** يُستدعى بعد تمهيد الواجهة بنجاح لإزالة القفل حتى يعمل الاسترداد بعد نشر لاحق. */
export function clearStaleChunkReloadGuard(): void {
  try {
    sessionStorage.removeItem(RELOAD_TS_KEY);
  } catch {
    /* ignore */
  }
}
