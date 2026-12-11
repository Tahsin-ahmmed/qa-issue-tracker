# End-to-end tests

These run against a **real Supabase project** (preferably a dedicated test project or a
local `supabase start` stack) — there are no mocks. Tests skip themselves when the
required configuration is missing.

## One-time setup

1. Apply the migrations to the test project (`supabase db push`).
2. Create four confirmed accounts (sign up through the app or the Supabase dashboard):
   - **admin**: creates an organization in the app (becomes its admin).
   - **qa** and **dev**: invited by the admin with roles *QA Engineer* and *Developer*.
     The dev account should be the only *Developer* in that org, or set `E2E_DEV_NAME`.
   - **outsider**: creates a *different* organization (used for isolation tests).
3. As admin, create at least one active project (the API security suite uses the first one).
4. Create `.env.e2e` in the repo root (never commit it):

```bash
VITE_SUPABASE_URL=https://<test-project>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<publishable/anon key>
E2E_ADMIN_EMAIL=...      E2E_ADMIN_PASSWORD=...
E2E_QA_EMAIL=...         E2E_QA_PASSWORD=...
E2E_DEV_EMAIL=...        E2E_DEV_PASSWORD=...
E2E_OUTSIDER_EMAIL=...   E2E_OUTSIDER_PASSWORD=...
# optional
E2E_DEV_NAME="Dana Developer"
E2E_BASE_URL=https://your-preview.netlify.app   # otherwise `npm run dev` is started
```

## Run

```bash
npx playwright install chromium   # first time only
npm run test:e2e
```

The QA flow suite creates a new project per run (`E2E Project <id>`); archive old ones from the Projects page.
