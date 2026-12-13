import { expect, test } from '@playwright/test'
import { requireAccounts, requireSupabase } from './env'
import { login, logout } from './helpers'

test.describe('authentication', () => {
  test('unauthenticated users are redirected to login', async ({ page }) => {
    requireSupabase()
    for (const path of ['/dashboard', '/issues', '/my-issues', '/board', '/settings/members']) {
      await page.goto(path)
      await expect(page).toHaveURL(/\/login\?next=/)
    }
  })

  test('rejects wrong credentials', async ({ page }) => {
    requireSupabase()
    await page.goto('/login')
    await page.getByLabel('Email').fill('nobody@example.invalid')
    await page.getByLabel('Password').fill('wrong-password')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('alert')).toContainText(/incorrect|invalid/i)
  })

  test('user can log in and log out', async ({ page }) => {
    requireAccounts()
    await login(page, 'qa')
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
    await logout(page)
    await page.goto('/dashboard')
    await expect(page).toHaveURL(/\/login/)
  })
})
