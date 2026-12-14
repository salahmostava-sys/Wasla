import { beforeEach, describe, expect, it, vi } from 'vitest';

const { upsertMock } = vi.hoisted(() => ({ upsertMock: vi.fn().mockImplementation(() => Promise.resolve()) }));
vi.mock('@services/userPermissionService', () => ({
  userPermissionService: { upsertPermissionsBulk: upsertMock },
}));

import { PERMISSION_PAGE_ENTRIES } from '@shared/constants/permissionPages';
import {
  buildDefaultPermissionRows,
  buildPermissionRows,
  getDefaultPermissionUpserts,
  getPermissionUpserts,
} from './permissionUpserts';

const firstKey = PERMISSION_PAGE_ENTRIES[0].key;
const secondKey = PERMISSION_PAGE_ENTRIES[1].key;

describe('permissionUpserts', () => {
  beforeEach(() => {
    upsertMock.mockClear();
  });

  it('builds a row only for pages present in the matrix and defaults approve/pay to false', () => {
    const rows = buildPermissionRows(
      { [firstKey]: { can_view: true, can_edit: true, can_delete: false } as never },
      'u1',
    );

    expect(rows).toEqual([
      {
        user_id: 'u1',
        permission_key: firstKey,
        can_view: true,
        can_edit: true,
        can_delete: false,
        can_approve: false,
        can_pay: false,
      },
    ]);
  });

  it('keeps explicit approve and pay flags', () => {
    const [row] = buildPermissionRows(
      { [secondKey]: { can_view: true, can_edit: true, can_delete: true, can_approve: true, can_pay: true } },
      'u1',
    );

    expect(row).toMatchObject({ can_approve: true, can_pay: true });
  });

  it('returns no rows for an empty matrix', () => {
    expect(buildPermissionRows({}, 'u1')).toEqual([]);
  });

  it('builds one default row per page for a known role', () => {
    const rows = buildDefaultPermissionRows('u1', 'admin');

    expect(rows).toHaveLength(PERMISSION_PAGE_ENTRIES.length);
    expect(rows.every((row) => row.user_id === 'u1')).toBe(true);
  });

  it('falls back to the viewer template for an unknown role', () => {
    const unknown = buildDefaultPermissionRows('u1', 'not-a-role' as never);
    const viewer = buildDefaultPermissionRows('u1', 'viewer');

    expect(unknown).toEqual(viewer);
  });

  it('sends the built rows to the bulk upsert in one call', async () => {
    const [promise] = getPermissionUpserts({ [firstKey]: { can_view: true, can_edit: false, can_delete: false } as never }, 'u1');
    await promise;
    expect(upsertMock).toHaveBeenCalledTimes(1);
    expect(upsertMock.mock.calls[0][0]).toHaveLength(1);

    const [defaults] = getDefaultPermissionUpserts('u2', 'viewer');
    await defaults;
    expect(upsertMock).toHaveBeenCalledTimes(2);
    expect(upsertMock.mock.calls[1][0]).toHaveLength(PERMISSION_PAGE_ENTRIES.length);
  });
});
