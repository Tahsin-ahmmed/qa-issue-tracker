import { expect, type Page } from '@playwright/test'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { accounts, supabaseKey, supabaseUrl, type Role } from './env'

export async function login(page: Page, role: Role) {
  const { email, password } = accounts[role]
  await page.goto('/login')
  await page.getByLabel('Email').fill(email!)
  await page.getByLabel('Password').fill(password!)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/(dashboard|onboarding)/)
}

export async function logout(page: Page) {
  await page.getByRole('button', { name: 'Account menu' }).click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/login/)
}

/** Selects a project from the header project selector. */
export async function selectProject(page: Page, name: string) {
  await page.getByRole('combobox', { name: 'Current project' }).first().click()
  await page.getByRole('option', { name: new RegExp(name) }).click()
}

/** An authenticated supabase-js client for API-level security checks (publishable key only). */
export async function apiClient(role: Role): Promise<{ client: SupabaseClient; userId: string }> {
  const client = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await client.auth.signInWithPassword({ email: accounts[role].email!, password: accounts[role].password! })
  if (error || !data.user) throw new Error(`Could not sign in as ${role}: ${error?.message}`)
  return { client, userId: data.user.id }
}

/** 1x1 PNG for upload tests. */
export const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)
