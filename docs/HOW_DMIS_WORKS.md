# DMIS operations

## Production

- Site: https://dmis.dairytop.com, served by GitHub Pages from `Lakshmanprabhuk/Dairytop`, branch `main`.
- Supabase project: `zirtqjgtdqcerkvovdvw`. Existing Auth accounts and database permissions are retained.
- After Supabase sign-in, the frontend downloads `dash.json` from private bucket `dmis`. Business data is not bundled into Pages.
- The 14 business pages, admin-only usage analytics, English/Dutch UI, and local-only chatbot come from the reviewed dev source `ca0cd037d002b57b3f38d79b38c7e6cb0b15bc2f`.
- Existing month-start behavior is preserved: calendar MTD, current month in selectors, and latest actual invoice date in the tooltip.

## Data refresh

Supabase cron `dmis-generate-0900-ist` runs at `30 3 * * 1-6` UTC (Monday–Saturday 09:00 IST). It calls `dmis.trigger_generate()`, which reads these `dmis.settings` values:

| Key | Production value |
|---|---|
| github_repo | Lakshmanprabhuk/Dairytop |
| github_workflow | generate_data.yml |
| github_ref | main |

The dispatcher uses the existing Vault credential; never put it in frontend code. GitHub Actions downloads the latest ZIP from Drive, runs the same business calculations and validation as dev, writes temporary output, and uploads the validated snapshot to private Storage. It then posts “Dashboard data updated successfully.” on issue #1. GitHub delivers email according to the issue subscription and account notification settings. This confirms upload success, not independent inbox delivery.

There is no GitHub cron for generation and no Resend dependency. Frontend deployments happen for code changes. Data uploads take effect when the dashboard next loads its data; an already-open dashboard is not automatically reloaded.

Only production should write the live object. The old dev generator is disabled at cutover. Production workflow runs on other branches write `previews/migration-<run-id>.json` and send no production notice. Preview objects must never be bundled into Pages.

## Configuration

Actions variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`.
Actions secrets: `SUPABASE_SECRET_KEY`, `GDRIVE_CREDENTIALS`, `DRIVE_FOLDER_ID`.
The secret Supabase key is used only by the generator; Pages receives only the publishable key. Existing database admin checks protect analytics regardless of UI visibility. No analytics schema migration is required for this move.

## Checks

`npm ci`, `npm run build`, and `DASH_JSON=/private/local/dash.json npm test`.

Check sign-in and sign-out, ordinary-user denial of analytics, admin analytics, December MTD and period selector, invoice tooltip, and local chatbot. Confirm the built output contains no business data fixture or server key. A test workflow run must use the migration branch to keep the live snapshot untouched.

After cutover, confirm the workflow succeeds, Storage advances, issue #1 receives one success comment, and the live site loads the uploaded snapshot. Check inbox delivery separately when Outlook is available.

## Rollback

Pre-migration production commit: `fa4d6cc0526add00bab4421f8e71c5b5f09fce50`.
Backup branch: `rollback/pre-supabase-20261203`.
Previous deployed Pages run: `47043796242`.
Previous Supabase dispatcher: repository `Lakshmanprabhuk/Dairytop-dev`, workflow `generate_data.yml`, ref `main`.
The Supabase schedule and database schema are not changed by this migration.

For a full rollback:

1. Revert the migration commit with `git revert <migration-commit>` and push to `main`. This restores the previous frontend, bundled snapshot, Pages build, and former GitHub generation schedule. Do not reset or force-push shared history.
2. Restore `dmis.settings.github_repo` to `Lakshmanprabhuk/Dairytop-dev` and re-enable that repository's generator workflow. This restores the previous dev data pipeline. Verify production's restored workflow and dev's dispatcher match the pre-migration state.
3. Wait for the reverted Pages deployment and check https://dmis.dairytop.com. Domain/DNS and HTTPS settings stay in place.

A frontend rollback alone leaves the production Supabase dispatcher active, so restore automation as part of a full rollback. The original snapshot remains in Git history and the backup branch; no history rewrite is needed.
