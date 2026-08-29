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
  column_type?: CustomColumnType;
}

export type CustomColumnType = 'deduction' | 'earning' | 'addition' | 'allowance' | 'bonus' | 'extra';

const POSITIVE_CUSTOM_COLUMN_TYPES = new Set<CustomColumnType>([
  'earning',
  'addition',
  'allowance',
  'bonus',
  'extra',
]);

/** Business classification for payroll math; intentionally independent of UI tone/colors. */
export const isCustomColumnAddition = (columnType: CustomColumnType | 'neutral' | undefined): boolean =>
  typeof columnType === 'string'
  && columnType !== 'neutral'
  && POSITIVE_CUSTOM_COLUMN_TYPES.has(columnType);

export const isCustomColumnDeduction = (columnType: CustomColumnType | 'neutral' | undefined): boolean =>
  !isCustomColumnAddition(columnType);

const CUSTOM_COLUMN_TYPES = new Set<CustomColumnType>([
  'deduction',
  'earning',
  'addition',
  'allowance',
  'bonus',
  'extra',
]);

const isCustomColumnType = (value: unknown): value is CustomColumnType =>
  typeof value === 'string' && CUSTOM_COLUMN_TYPES.has(value as CustomColumnType);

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
      const columnType = (item as { column_type?: unknown }).column_type;
      return [{
        key: (item as { key: string }).key,
        label: (item as { label: string }).label,
        ...(isCustomColumnType(columnType) ? { column_type: columnType } : {}),
      }];
    }

    return [];
  });
};
