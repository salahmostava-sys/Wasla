export const shortName = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 2) return name;
  return `${parts[0]} ${parts[1]}`;
};

// Canonical implementation lives in @shared/lib/text — re-exported here so the
// existing `@modules/orders/lib/text` import sites keep working unchanged.
export { toCellText } from '@shared/lib/text';
