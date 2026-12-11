import { test } from '@playwright/test'

export type Role = 'admin' | 'qa' | 'dev' | 'outsider'

export const accounts: Record<Role, { email?: string; password?: string }> = {
  admin: { email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD },
  qa: { email: process.env.E2E_QA_EMAIL, password: process.env.E2E_QA_PASSWORD },
  dev: { email: process.env.E2E_DEV_EMAIL, password: process.env.E2E_DEV_PASSWORD },
  outsider: { email: process.env.E2E_OUTSIDER_EMAIL, password: process.env.E2E_OUTSIDER_PASSWORD },
}

export const supabaseUrl = process.env.VITE_SUPABASE_URL ?? ''
export const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ''

export const hasSupabase = Boolean(supabaseUrl && supabaseKey)
export const hasAccounts = hasSupabase && Object.values(accounts).every((a) => a.email && a.password)

export function requireSupabase() {
  test.skip(!hasSupabase, 'Set VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY (see e2e/README.md)')
}

export function requireAccounts() {
  test.skip(!hasAccounts, 'Set the E2E_* test account variables (see e2e/README.md)')
}

/** Short unique suffix so repeated runs don't collide. */
export const runId = Date.now().toString(36).slice(-5).toUpperCase()
