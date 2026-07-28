/**
 * User-defined extra columns attached to a platform app.
 *
 * Lives in shared/ rather than the apps module because both the apps module and
 * the shared colour hook parse this shape — keeping it here is what stops
 * `shared/hooks/useAppColors` and `modules/apps/lib/appsModel` importing each
 * other in a cycle.
 */
export interface CustomColumn {
  key: string;
  label: string;
}

/** Coerces an untrusted JSON value into a CustomColumn list, dropping bad entries. */
export const normalizeCustomColumns = (value: unknown): CustomColumn[] => {
  if (!Array.isArray(value)) return [];

  return value.flatMap((item) => {
    if (
      item &&
      typeof item === 'object' &&
      typeof (item as { key?: unknown }).key === 'string' &&
      typeof (item as { label?: unknown }).label === 'string'
    ) {
      return [
        {
          key: (item as { key: string }).key,
          label: (item as { label: string }).label,
        },
      ];
    }

    return [];
  });
};
