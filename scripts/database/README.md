# Historical database one-off scripts

These Node scripts are **archived tooling** from earlier RLS and schema consolidation work. They are **not** wired to `package.json`, CI, or the baseline bootstrap.

| Script | Purpose (historical) |
|--------|----------------------|
| `generate_rls.js` / `generate_rls_v2.js` | Query linked Supabase policies and emit consolidation SQL |
| `fix_all_rls.js` | Bulk RLS repair generator |
| `fix_auth_role.js` / `fix_remaining_auth_uid.js` | Auth-role / `auth.uid()` migration helpers |
| `generate_fk_indexes.js` | Suggest FK indexes from schema introspection |

## Safety

- **Do not run casually** against production or linked projects without explicit review.
- **Do not re-run** expecting idempotent results — output was meant to be reviewed and applied as numbered migrations at a point in time.
- Prefer current workflows: `supabase/migrations/`, `npm run db:baseline-reset`, and `DATABASE_CHANGE_POLICY.md`.

For disposable local validation SQL, see tracked files under `supabase/oneoff/` (except local-only production-parity fixtures listed in `.gitignore`).
