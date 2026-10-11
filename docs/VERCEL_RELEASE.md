# Vercel release procedure

The project `muhimmataltawseel` in `salahmostava-sys-projects` uses the GitHub
repository `salahmostava-sys/Wasla`. Merge reviewed changes into the configured
Production branch, `main`, to create a Production deployment. Other branches
provide previews. Do not leave `git.deploymentEnabled.main: false` in
`vercel.json` after a temporary release hold is resolved.

## Before merging a release

1. Wait for the relevant GitHub build, test and security checks to pass.
   Check the instrumented frontend locally with
   `npm run build:instrumented -w frontend` followed by `npm run audit:bundle`.
   This includes the monitoring SDK and Sentry release/debug IDs without an
   upload token or external source-map upload, using the existing size limits.
2. If the release needs database changes, apply them through
   `npm run db:deploy:production` with the real approvals and evidence required
   by [DATABASE_CHANGE_POLICY.md](../DATABASE_CHANGE_POLICY.md). Verify the
   applied history and post-deployment database gate before releasing the app.
3. Verify login and session compatibility with an authorized dedicated test
   account. Account creation and session revocation must stay scoped to that
   account; never revoke an existing user's sessions for a smoke test.
4. Verify Production environment variables. The server accepts the existing
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` aliases, and requires
   `SUPABASE_SERVICE_ROLE_KEY`. Existing scheduled Telegram handlers require a
   dedicated `CRON_SECRET` in Production. Store secrets in Vercel, never Git.

## Verify the deployment

Use the authenticated Vercel CLI with `--scope salahmostava-sys-projects`:

```powershell
vercel ls muhimmataltawseel --environment production --json --limit 1 --scope salahmostava-sys-projects
vercel inspect <deployment-url> --json --scope salahmostava-sys-projects
```

Confirm `READY`, the Production target, and the Git commit matching the merged
`main`. Open `https://muhimat.vercel.app/login` in a browser and verify the
critical flows for which a test account has been authorized. Preview checks
alone do not prove that the Production environment works. Do not invoke
scheduled Telegram routes manually as a deployment check.

The database gateway enforcement remains staged and disabled. App publishing
does not authorize its activation; follow [DOS_PROTECTION.md](DOS_PROTECTION.md)
for that separate rollout.

## Recovery

Record the previous working Production deployment before releasing. If the new
app fails critical checks, use `vercel rollback <previous-deployment-url>` with
the same scope. Confirm gateway enforcement is disabled before rolling back.
Do not reset the database or rewrite applied migrations to undo an app release.
If Git deployment fails, inspect its actual build log and fix the cause; a
successful preview is not evidence that a Production deployment occurred.
