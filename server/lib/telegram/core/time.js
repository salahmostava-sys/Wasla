/** The one Riyadh clock: Telegram flows are scoped to Asia/Riyadh days and months, never UTC. */

function riyadhParts(now, fields) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', ...fields }).formatToParts(now);
  const part = (type) => parts.find((token) => token.type === type)?.value;
  return { year: part('year'), month: part('month'), day: part('day') };
}

/** 'YYYY-MM-DD' for the Riyadh calendar day of `now`. */
export function riyadhToday(now = new Date()) {
  const { year, month, day } = riyadhParts(now, { year: 'numeric', month: '2-digit', day: '2-digit' });
  return `${year}-${month}-${day}`;
}

/** 'YYYY-MM' for the Riyadh calendar month of `now`. */
export function riyadhMonth(now = new Date()) {
  const { year, month } = riyadhParts(now, { year: 'numeric', month: '2-digit' });
  return `${year}-${month}`;
}
