import type { FilterState } from '@shared/hooks/useAdvancedFilter';

function matchesSearch<T extends Record<string, unknown>>(
  item: T,
  field: keyof T | (keyof T)[],
  values: string[],
): boolean {
  const query = values[0]?.trim().toLocaleLowerCase();
  if (!query) return true;
  const fields = Array.isArray(field) ? field : [field];
  return fields.some((searchField) => String(item[searchField] ?? '').toLocaleLowerCase().includes(query));
}

function matchesRangeCondition<T extends Record<string, unknown>>(
  item: T,
  key: string,
  field: keyof T | (keyof T)[],
  values: string[],
): boolean {
  const resolvedField = Array.isArray(field) ? field[0] : field;
  const rawValue = item[resolvedField];
  const [from, to] = values;

  if (key === 'date_range' || key.endsWith('_date_range')) {
    return isWithinDateRange(String(rawValue ?? ''), from, to);
  }
  return isWithinNumericRange(Number(rawValue), from, to);
}

function isWithinDateRange(value: string, from?: string, to?: string): boolean {
  if (from && value < from) return false;
  return !(to && value > to);
}

function parseNumericBound(raw?: string): number | null {
  return raw === '' || raw === undefined ? null : Number(raw);
}

function satisfiesBound(bound: number | null, isSatisfied: (bound: number) => boolean): boolean {
  if (bound === null) return true;
  return Number.isFinite(bound) && isSatisfied(bound);
}

function isWithinNumericRange(value: number, from?: string, to?: string): boolean {
  if (!Number.isFinite(value)) return false;
  return satisfiesBound(parseNumericBound(from), (min) => value >= min)
    && satisfiesBound(parseNumericBound(to), (max) => value <= max);
}

export function applyFilters<T extends Record<string, unknown>>(
  data: T[],
  filters: FilterState,
  fieldMap: Record<string, keyof T | (keyof T)[]>,
): T[] {
  return data.filter((item) => {
    return Object.entries(filters).every(([key, values]) => {
      if (!values || values.length === 0) return true;
      const field = fieldMap[key];
      if (!field) return true;

      if (key === 'search' || key.endsWith('_search')) {
        return matchesSearch(item, field, values);
      }

      if (key.endsWith('_range') || key === 'date_range') {
        return matchesRangeCondition(item, key, field, values);
      }

      const resolvedField = Array.isArray(field) ? field[0] : field;
      const itemVal = String(item[resolvedField] ?? '');
      return values.includes(itemVal);
    });
  });
}
