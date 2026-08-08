import { TableActions, TABLE_ACTIONS_IMPORT_MAX_BYTES, type TableActionsProps } from './TableActions';

/** Kept for callers using the older name; both APIs now share one implementation. */
export const DATA_TABLE_IMPORT_MAX_BYTES = TABLE_ACTIONS_IMPORT_MAX_BYTES;
export type DataTableActionsProps = TableActionsProps;

export function DataTableActions(props: Readonly<DataTableActionsProps>) {
  return <TableActions {...props} />;
}
