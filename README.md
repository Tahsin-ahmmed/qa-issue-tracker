# QA Issue Tracker

A multi-organization QA issue tracker for testing teams. QA engineers report bugs with screenshot and video evidence. Developers fix them, and QA verifies each fix through a configurable workflow.

**Stack:** React 19 + TypeScript + Vite, Tailwind CSS 4 + shadcn/ui, React Router, TanStack Query, React Hook Form + Zod, dnd-kit, Recharts, date-fns.
**Backend:** Supabase (Postgres, Auth, Storage, Row Level Security, RPC functions, triggers, Realtime, one Edge Function).
**Hosting:** Netlify (static SPA). There is no separate Node backend.

---

## Features

- Organizations, each with multiple projects. Users can belong to several organizations, with roles **Admin**, **QA** and **Developer**.
- Issues get sequential per-project keys (`WEB-0001`), assigned inside a database transaction. Priority and severity are separate fields. Issues also have labels, an assignee, environment details, steps to reproduce, and expected and actual results.
- Server-side filtering, sorting and pagination, with filter state kept in the URL. Results export to CSV, and the export is protected against formula injection.
- Evidence uploads (PNG, JPG, WEBP, MP4, WEBM, up to 25 MB) go to a **private** bucket and are viewed through short-lived signed URLs. Issues can also carry external links; only `http(s)` URLs are accepted.
- Configurable workflow per project. Stages and transitions are tables. Transitions run through a secure RPC that enforces allowed roles, the comment required for QA Failed, and the rule that a developer can only move their own issues. The RPC records who verified each fix.
- Kanban board with drag and drop. Moves update the board optimistically and roll back if the server rejects them.
- Comments, related issues, notifications, and an **append-only audit history** written only by database triggers and RPCs.
- Dashboard built from live aggregate queries: totals, a created-vs-resolved trend, and counts by priority, stage and assignee. Every chart can also be shown as a table.
- Team management: invite by email, change roles, remove members. The database blocks removing the last admin of an organization.

## Security model (summary)

- **Every table has RLS enabled.** The default Supabase grants are revoked and replaced with narrow table- and column-level grants.
- Protected columns cannot be updated directly: `issues.stage_id`, `issues.number` and `issues.reporter_id`. Stage changes only happen through `transition_issue()`.
- `SECURITY DEFINER` functions use `search_path = ''`, and EXECUTE on them is granted only to the `authenticated` role.
- Trusted columns are set server-side by triggers, never taken from the client: `author_id`, `uploaded_by`, `reporter_id`, `org_id`, and storage paths.
- The `qa-evidence` bucket is private. Its storage policies tie each object path (`org/project/issue/file`) to project access.
- The service-role key is used **only** inside the `invite-member` Edge Function. It never appears in a `VITE_` variable.
- Database errors are mapped to friendly messages; raw Postgres errors are never shown in the UI.

These guarantees are covered by 43 tests (`tests/db/security.test.ts`). They run the real migrations in an embedded Postgres (PGlite) and query as real users, each with their own JWT claims.

---

## Local development

Requirements: **Node 20.19+** (22 recommended) and npm.

```bash
npm install
cp .env.example .env.local      # then fill in the two values below
npm run dev                     # http://localhost:5173
```

| Variable | Where to find it |
|---|---|
| `VITE_SUPABASE_URL` | Supabase dashboard → Project Settings → API → Project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Same page → the publishable key (or the legacy `anon` key) |

> ⚠️ Never put the `service_role` / secret key in any `VITE_*` variable. Vite inlines `VITE_*` values into the public JavaScript bundle.

Without these variables, the app shows a "Supabase is not configured" screen instead of crashing.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Type-check + production build into `dist/` |
| `npm run typecheck` | Type-check app, tests and configs |
| `npm run lint` | oxlint |
| `npm test` | All Vitest projects (unit, component, database/RLS) |
| `npm run test:unit` | Unit + React Testing Library component tests |
| `npm run test:db` | Migrations + RLS/security tests in embedded Postgres (no Docker, no Supabase needed) |
| `npm run test:e2e` | Playwright end-to-end tests (needs a real Supabase project, see `e2e/README.md`) |
| `npm run db:push` | `supabase db push`: apply migrations to the linked project |
| `npm run functions:deploy` | Deploy the `invite-member` Edge Function |

---

## Deployment guide

### 1. Create the Supabase project

1. Create a project at <https://supabase.com/dashboard>.
2. Copy the **Project URL** and the **publishable (anon) key** from Project Settings → API.
3. Note the **project ref**: the subdomain in `https://<ref>.supabase.co`.

### 2. Apply the database migrations

The migrations in `supabase/migrations/` create the schema, the security functions, the RLS policies, the storage bucket and its policies, the reporting functions and the realtime publication.

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

You do not need to create a storage bucket by hand. The migration creates `qa-evidence` as **private**, with a 25 MB limit and a MIME allow-list.

### 3. Configure Auth

In the Supabase dashboard, go to **Authentication → URL Configuration**:

- **Site URL**: your production URL, e.g. `https://your-site.netlify.app`
- **Redirect URLs**: add
  - `https://your-site.netlify.app/set-password`
  - `http://localhost:5173/set-password` (for local development)

Password reset and invitation emails both land on `/set-password`.
Keep **email confirmation enabled**. Pending invitations are claimed only by a user whose email address is confirmed.

### 4. Deploy the invitation Edge Function

Invitations are recorded by the `invite_member` RPC, so access is granted as soon as the person signs up. The invitation *email* is sent by the `invite-member` Edge Function, which needs the service-role key and therefore runs on Supabase's servers:

```bash
npx supabase secrets set SITE_URL=https://your-site.netlify.app
npx supabase secrets set ALLOWED_ORIGINS=https://your-site.netlify.app,http://localhost:5173
npm run functions:deploy
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are injected into Edge Functions automatically by Supabase. Do not set them yourself.
If the function is not deployed, invitations still work: the UI says the email could not be sent, and the invitee can sign up with the invited address.

For production email volume, configure a custom SMTP provider under Authentication → Emails. Supabase's built-in sender is rate-limited.

### 5. Create the first admin

There is no seeded admin and no hardcoded user. To bootstrap:

1. Open the deployed app and **sign up**.
2. Confirm the email address.
3. Sign in. The onboarding screen asks you to **create an organization**, which makes you its Admin.
4. Create a project (Projects → New project). The default 8-stage workflow and starter labels are created automatically.
5. Invite your team from **Team**.

### 6. Deploy to Netlify

1. Push this repository to GitHub.
2. In Netlify, choose **Add new site → Import an existing project → GitHub**, then pick the repository.
3. The build settings are read from `netlify.toml`: build command `npm run build`, publish directory `dist`, Node 22.
4. Under **Site configuration → Environment variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
5. Deploy. `netlify.toml` already includes the SPA fallback redirect (`/* → /index.html 200`), security headers, and a CSP that allows `*.supabase.co`.

If you use a custom domain, add it to the Supabase Site URL and Redirect URLs, and to the `SITE_URL`/`ALLOWED_ORIGINS` function secrets.

### 7. Verify production

1. Sign up, create an organization and a project.
2. Create an issue with a screenshot attached, then open the attachment (signed URL).
3. Drag the issue across the board. Moving it to **QA Failed** must ask for a reason.
4. Open the issue's **History** tab and check that each step was recorded.
5. Invite a second account as Developer. Confirm it cannot open the workflow settings and cannot move issues that are not assigned to it.
6. Optionally run the E2E suite against production (see below).

---

## Testing

```bash
npm test             # unit + component + database/RLS (no external services)
npm run test:e2e     # end-to-end, against a real Supabase project
```

- **Unit tests** cover the workflow rules, permission helpers, Zod schemas, URL filter parsing, CSV escaping, upload validation and error mapping.
- **Component tests** (React Testing Library) cover the login form, issue form, filter bar, assignee select, issue card and transition menu.
- **Database tests** apply every migration to PGlite (an embedded Postgres) with a small Supabase shim (`auth.uid()`, roles, storage schema). They run each query as a specific user, the same way PostgREST does. They cover organization isolation, role enforcement, the last-admin rule, issue numbering, transition rules, append-only history, comment spoofing, storage path and MIME rules, and the dashboard aggregates.
- **E2E tests** (Playwright) run the full QA acceptance flow and direct-API security checks. They need three test accounts; see [`e2e/README.md`](e2e/README.md).

## Project layout

```
src/
  app/            providers, router
  components/     ui (shadcn), layout, common building blocks
  features/       auth, organizations, projects, issues, workflow (board),
                  attachments, comments, notifications, team, dashboard, settings
  lib/            supabase client, env, errors, permissions, csv, query keys
  types/          domain types
supabase/
  migrations/     schema, triggers, RPCs, RLS, storage + reporting
  functions/      invite-member Edge Function
tests/db/         PGlite harness + RLS/security tests
e2e/              Playwright specs
```

See [`DEVELOPMENT_STATUS.md`](DEVELOPMENT_STATUS.md) for phase-by-phase status and known limitations.
