/**
 * One owner for `document.title`.
 *
 * Three places used to write it independently — the route frame («المشروع | الصفحة»),
 * the settings provider (the project name alone) and the alerts badge, which
 * captured whatever title happened to be there first and kept re-applying it. The
 * tab therefore showed «(74) وصلة» on one page and «(74) شركة مهمة التوصيل» on the
 * next. Each now sets only its own part and the title is rebuilt from both.
 */
let baseTitle = '';
let badgeCount = 0;

function render() {
  if (typeof document === 'undefined') return;
  const base = baseTitle || document.title.replace(/^\(\d+\+?\)\s*/, '');
  const badge = badgeCount > 99 ? '99+' : String(badgeCount);
  document.title = badgeCount > 0 ? `(${badge}) ${base}` : base;
}

export function setDocumentBaseTitle(title: string) {
  baseTitle = title.trim();
  render();
}

export function setDocumentTitleBadge(count: number) {
  badgeCount = Number.isFinite(count) && count > 0 ? Math.trunc(count) : 0;
  render();
}

/** Test helper. */
export function resetDocumentTitleState() {
  baseTitle = '';
  badgeCount = 0;
}
