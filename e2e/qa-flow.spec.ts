/**
 * The full acceptance flow from the spec, against real Supabase data:
 * admin creates a project -> QA reports a bug with evidence and assigns a developer
 * -> developer comments and submits for QA -> QA fails it with a reason
 * -> history and dashboard reflect the changes.
 */
import { expect, test, type Page } from '@playwright/test'
import { requireAccounts, runId } from './env'
import { login, logout, PNG_1PX, selectProject } from './helpers'

const projectName = `E2E Project ${runId}`
const projectKey = `E${runId}`.slice(0, 10)
let issueUrl = ''

async function transition(page: Page, current: RegExp, target: string, reason?: string) {
  await page.getByRole('button', { name: current }).click()
  await page.getByRole('menuitem', { name: new RegExp(target) }).click()
  if (reason) {
    await page.getByLabel(/Failure reason|Comment/).fill(reason)
    await page.getByRole('button', { name: /Mark QA Failed|Move to/ }).click()
  }
  await expect(page.getByRole('button', { name: new RegExp(`Stage: ${target}`) })).toBeVisible()
}

test.describe.serial('QA workflow acceptance flow', () => {
  test.beforeEach(() => requireAccounts())

  test('admin creates a project that receives the default workflow', async ({ page }) => {
    await login(page, 'admin')
    await page.goto('/projects')
    await page.getByRole('button', { name: 'New project' }).click()
    await page.getByLabel(/^Name/).fill(projectName)
    await page.getByLabel(/^Key/).fill(projectKey)
    await page.getByRole('button', { name: 'Create project' }).click()
    await expect(page.getByText(`Created ${projectName}`)).toBeVisible()

    await page.goto('/settings/workflow')
    for (const stage of ['Reported', 'Assigned', 'In Development', 'Ready for QA', 'QA Testing', 'QA Failed', 'QA Passed', 'Closed']) {
      await expect(page.getByRole('main').getByText(stage, { exact: true }).first()).toBeVisible()
    }
    await logout(page)
  })

  test('QA reports a bug with evidence, labels and an assignee', async ({ page }) => {
    await login(page, 'qa')
    await selectProject(page, projectName)
    await page.goto('/issues/new')
    await page.getByLabel(/^Title/).fill(`Checkout total excludes tax ${runId}`)
    await page.getByLabel(/^Description/).fill('The order total on the checkout page does not include VAT.')
    await page.getByLabel('Steps to reproduce').fill('1. Add an item\n2. Open checkout\n3. Compare totals')
    await page.getByLabel('Expected result').fill('Total includes VAT')
    await page.getByLabel('Actual result').fill('Total excludes VAT')

    await page.getByRole('combobox', { name: 'Priority' }).click()
    await page.getByRole('option', { name: /High/ }).click()
    await page.getByRole('combobox', { name: 'Labels' }).click()
    await page.getByRole('option', { name: /Functional/ }).click()
    await page.keyboard.press('Escape')
    await page.getByRole('combobox', { name: 'Assignee' }).click()
    await page.getByRole('option', { name: new RegExp(process.env.E2E_DEV_NAME ?? 'Developer') }).first().click()

    // Invalid file types are rejected before upload.
    await page.getByLabel('Attach files').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') })
    await expect(page.getByText(/unsupported file type/)).toBeVisible()

    await page.getByLabel('Attach files').setInputFiles({ name: 'screenshot.png', mimeType: 'image/png', buffer: PNG_1PX })
    await page.getByRole('button', { name: 'Add link' }).click()
    await page.getByLabel(/^URL/).fill('https://www.loom.com/share/e2e-recording')
    await page.getByLabel('Title', { exact: true }).fill('Screen recording')
    await page.getByRole('dialog').getByRole('button', { name: 'Add link' }).click()

    await page.getByRole('button', { name: 'Create issue' }).click()
    await expect(page).toHaveURL(new RegExp(`/issues/${projectKey}-\\d{4}$`))
    issueUrl = new URL(page.url()).pathname
    await expect(page.getByText(`${projectKey}-0001`).first()).toBeVisible()
    await expect(page.getByText('screenshot.png')).toBeVisible()
    await expect(page.getByText('Screen recording')).toBeVisible()

    await transition(page, /Stage: Reported/, 'Assigned')
    await logout(page)
  })

  test('developer views, comments and submits the issue for QA', async ({ page }) => {
    await login(page, 'dev')
    await page.goto(issueUrl)
    await expect(page.getByRole('heading', { name: /Checkout total excludes tax/ })).toBeVisible()
    await page.getByLabel('Comment').fill('Fixed the VAT calculation in build 1.4.3')
    await page.getByRole('button', { name: 'Comment', exact: true }).click()
    await expect(page.getByText('Fixed the VAT calculation in build 1.4.3')).toBeVisible()

    await transition(page, /Stage: Assigned/, 'In Development')
    await transition(page, /Stage: In Development/, 'Ready for QA')
    // QA-only transitions are not offered to developers.
    await page.getByRole('button', { name: /Stage: Ready for QA/ }).click()
    await expect(page.getByText(/No transitions available/)).toBeVisible()
    await page.keyboard.press('Escape')
    await logout(page)
  })

  test('QA verifies the fix and fails it with a reason; history records it', async ({ page }) => {
    await login(page, 'qa')
    await page.goto(issueUrl)
    await transition(page, /Stage: Ready for QA/, 'QA Testing')
    await transition(page, /Stage: QA Testing/, 'QA Failed', 'VAT still missing for EU addresses')

    await page.getByRole('tab', { name: 'Activity' }).click()
    const history = page.getByRole('list', { name: 'Activity history' })
    await expect(history.getByText(/failed QA/)).toBeVisible()
    await expect(history.getByText('VAT still missing for EU addresses')).toBeVisible()
    await expect(history.getByText(/assigned the issue to/)).toBeVisible()
    await expect(history.getByText(/added evidence/).first()).toBeVisible()
  })

  test('dashboard reflects real issue statistics', async ({ page }) => {
    await login(page, 'qa')
    await selectProject(page, projectName)
    await page.goto('/dashboard')
    await page.getByRole('combobox', { name: 'Project' }).click()
    await page.getByRole('option', { name: new RegExp(projectName) }).click()
    const tile = (label: string) => page.locator('p', { hasText: new RegExp('^' + label + '$') }).locator('xpath=..')
    await expect(tile('Total issues')).toContainText('1')
    await expect(tile('QA failed')).toContainText('1')
    await expect(tile('In progress')).toContainText('1')
  })
})
