# Archived scripts

Retired one-off scripts kept for history only. They are not wired to `package.json`, CI, git hooks or the baseline bootstrap, and nothing imports them. Do not run them against a live project without reading them first.

| Script | Purpose (historical) |
|--------|----------------------|
| `generate_rls.js` / `generate_rls_v2.js` | Query linked Supabase policies and emit consolidation SQL |
| `fix_all_rls.js` | Bulk RLS repair generator |
| `fix_auth_role.js` / `fix_remaining_auth_uid.js` | Auth-role / `auth.uid()` migration helpers |

The retired login profiler was removed after the December 2026 audit. Its historical measurements remain in `docs/PERFORMANCE_IMPROVEMENTS.md`.
