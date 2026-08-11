import type { FilterState } from '@shared/hooks/useAdvancedFilter';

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
        const query = values[0]?.trim().toLocaleLowerCase();
        if (!query) return true;
        const fields = Array.isArray(field) ? field : [field];
        return fields.some((searchField) => String(item[searchField] ?? '').toLocaleLowerCase().includes(query));
      }

      const resolvedField = Array.isArray(field) ? field[0] : field;
      const rawValue = item[resolvedField];
      const itemVal = String(rawValue ?? '');

      if (key.endsWith('_range') || key === 'date_range') {
        const [from, to] = values;
        if (key === 'date_range' || key.endsWith('_date_range')) {
          if (from && itemVal < from) return false;
          if (to && itemVal > to) return false;
          return true;
        }
        const numericValue = Number(rawValue);
        const min = from === '' || from === undefined ? null : Number(from);
        const max = to === '' || to === undefined ? null : Number(to);
        if (!Number.isFinite(numericValue)) return false;
        if (min !== null && (!Number.isFinite(min) || numericValue < min)) return false;
        if (max !== null && (!Number.isFinite(max) || numericValue > max)) return false;
        return true;
      }

      return values.includes(itemVal);
    });
  });
}
