export interface PaginationOrder {
  column: string;
  ascending: boolean;
}

export interface FetchAllPagesOptions {
  pageSize?: number;
  maxPages?: number;
  order?: PaginationOrder;
}

const DEFAULT_PAGE_SIZE = 1000;
const DEFAULT_MAX_PAGES = 1000;
const DEFAULT_ORDER: PaginationOrder = { column: 'id', ascending: true };

const requirePositiveInteger = (candidate: number, name: string) => {
  if (!Number.isInteger(candidate) || candidate < 1) {
    throw new Error(`${name} must be a positive integer`);
  }
};

export async function fetchAllPages<T>(
  fetchPage: (
    offset: number,
    limit: number,
    order: PaginationOrder,
  ) => Promise<{ data: T[] | null; error: unknown }>,
  options: FetchAllPagesOptions = {},
): Promise<T[]> {
  const pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE;
  const maxPages = options.maxPages ?? DEFAULT_MAX_PAGES;
  const order = options.order ?? DEFAULT_ORDER;
  requirePositiveInteger(pageSize, 'pageSize');
  requirePositiveInteger(maxPages, 'maxPages');
  const allRows: T[] = [];

  // Termination cases: an empty/short page returns; maxPages full pages fail closed.
  for (let pageIndex = 0; pageIndex < maxPages; pageIndex += 1) {
    const offset = pageIndex * pageSize;
    const { data, error } = await fetchPage(offset, pageSize, order);
    if (error) throw error;
    const rows = data ?? [];
    allRows.push(...rows);
    if (rows.length < pageSize) return allRows;
  }

  throw new Error(`Pagination exceeded maxPages (${maxPages})`);
}
