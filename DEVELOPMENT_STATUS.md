# Development Status

_Last updated: 2026-12-11_

## Verification summary

| Check | Command | Result |
|---|---|---|
| Unit + component tests | `npm run test:unit` | ✅ 63 passed |
| Database / RLS / security tests | `npm run test:db` | ✅ 43 passed (real migrations in PGlite) |
| All Vitest projects | `npx vitest run` | ✅ 17 files, 106 tests passed |
| Type-check | `npm run typecheck` | ✅ clean |
| Production build | `npm run build` | ✅ passes, no chunk-size warnings |
| Lint | `npm run lint` | ✅ 0 errors; remaining warnings are listed under "Known issues" |
| Playwright E2E | `npm run test:e2e` | ⚠️ **Not run.** 14 tests are written and discovered (`--list`); they need a Supabase project and test accounts |
| Supabase deployment (`db push`, function deploy) | n/a | ⚠️ **Not performed.** No Supabase credentials were available |
| Netlify deployment | n/a | ⚠️ **Not performed** |
| Manual browser check of the running UI | n/a | ⚠️ Not performed against a live backend |

## Phases

### Phase 1: Project foundation ✅
Vite + React + TypeScript (strict), Tailwind 4, shadcn/ui (new-york), router with lazy-loaded pages, TanStack Query, the Supabase client, env validation with a "not configured" screen, an error boundary, and the app layout (sidebar, header, breadcrumbs, organization and project switchers, mobile navigation).

### Phase 2: Database schema and security ✅
- `20261211000100_core_schema.sql`: all tables, enums, constraints and indexes.
- `20261211000200_helpers_and_triggers.sql`: role helpers, invitation claiming, the last-admin guard, default workflow seeding, validation triggers, and the history/notification triggers.
- `20261211000300_rpc.sql`: create_organization, invite_member, update_member_role, remove_member, create_project, create_issue (row-locked counter), set_issue_labels, set_issue_archived, transition_issue, reorder_stages, set_initial_stage.
- `20261211000400_security.sql`: revokes the default grants; adds RLS policies on every table, column-level update grants, the `issue_list` view (security_invoker), and function EXECUTE grants.
- `20261211000500_storage_reporting_realtime.sql`: the private `qa-evidence` bucket and its policies, `dashboard_stats()`, and the realtime publication.

### Phase 3: Authentication and organizations ✅
Login, signup, password reset, invite acceptance (`/set-password`), the profile page, onboarding (create an organization), the organization switcher, and automatic claiming of pending invitations.

### Phase 4: Projects ✅
Project list, creation (key suggestion and validation), and settings: members-only access, the developer permissions, project members, and archiving.

### Phase 5: Issues ✅
Create, edit (only changed fields are sent), detail page (realtime), and list with server-side filters, sorting and pagination kept in the URL. Also labels, related issues, archiving, and CSV export.

### Phase 6: Evidence ✅
Upload with progress and client-side validation (the server re-checks both the storage policy and the metadata constraint). Orphaned files are cleaned up when the metadata insert fails. Signed-URL viewing, external links, and deletion (by the uploader or an admin).

### Phase 7: Workflow and board ✅
Workflow settings (stages, transitions, roles, required comments, the QA flags) and the dnd-kit board, which only lets you drop on allowed targets, updates optimistically and rolls back on failure. Also the transition menu, and the comment dialog that is required when moving to QA Failed.

### Phase 8: Collaboration ✅
Comments (create, edit own, delete own or as admin), an activity timeline built from `issue_history`, and in-app notifications for assignment, status changes and comments, delivered over realtime.

### Phase 9: Dashboard ✅
Totals, a created-vs-resolved trend, and counts by priority, stage and assignee, plus a recent-activity list. Filters for project, date range and assignee. Every chart has a table view. Nothing on the dashboard is hardcoded; all of it comes from `dashboard_stats()` under RLS.

### Phase 10: Team management ✅
Invite dialog (RPC plus Edge Function email), pending invitations (revoke), role changes and member removal, with last-admin protection enforced in the database.

### Phase 11: Tests ✅ (E2E written, not executed)
See the verification summary. E2E specs: `e2e/auth.spec.ts`, `e2e/qa-flow.spec.ts` (the full QA → Dev → QA failed acceptance flow), and `e2e/api-security.spec.ts` (direct PostgREST and storage attacks using real user tokens).

### Phase 12: Deployment configuration ✅ (not deployed)
`netlify.toml` (SPA redirect, security headers, CSP, caching), `.env.example`, `supabase/config.toml`, and the README deployment guide.

## What is needed from you

1. **A Supabase project**: put `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local` and in Netlify.
2. **Run** `npx supabase link --project-ref <ref>` and then `npx supabase db push`.
3. **Set the Auth URL configuration** (Site URL and the `/set-password` redirect URLs).
4. **Set the function secrets** `SITE_URL` and `ALLOWED_ORIGINS`, then run `npm run functions:deploy`.
5. **For E2E tests**: three confirmed accounts (admin, QA, developer) in one organization, given as `E2E_*` variables in `.env.e2e` (see `e2e/README.md`).

## Known issues and limitations

- **E2E and production behaviour are unverified** until the steps above are completed. The database tests use PGlite plus a shim of Supabase's `auth`/`storage` schemas. They cover the SQL logic and RLS, but not GoTrue, the Storage API or PostgREST themselves.
- PGlite runs one connection at a time, so the "concurrent issue numbering" test runs its calls one after another. In real Postgres, uniqueness under concurrency comes from the row lock in `create_issue` (`update ... set issue_counter = issue_counter + 1 returning`) and the `unique(project_id, number)` constraint.
- Domain types are hand-written (`src/types/domain.ts`), not produced by `supabase gen types`. After linking a project, generating them would add compile-time checking of query column names.
- Notifications are in-app only; no email notifications are sent. @mentions in comments are not implemented.
- Remaining lint warnings: `only-export-components` (fast-refresh hints in files that export a hook or constant alongside a component), a React Compiler note about `react-hook-form`'s `watch`, and a `Date` call inside a memoised range calculation. None of them affect correctness.
- Video evidence plays in the browser's native player. Thumbnails are not generated.

## Suggested next steps

1. Connect a Supabase project, push the migrations, and run `npm run test:e2e`.
2. Deploy to Netlify and complete the production checks in the README.
3. Generate Supabase types and switch the query hooks over to them.
4. Optional extras: email notifications, @mentions, saved filters, and per-project custom fields.
