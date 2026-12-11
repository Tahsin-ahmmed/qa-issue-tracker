/**
 * Security checks straight against the Supabase API with real user sessions
 * (publishable key + JWT, exactly what a malicious client could do).
 */
import { expect, test } from '@playwright/test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireAccounts } from './env'
import { apiClient, PNG_1PX } from './helpers'

interface Ctx { client: SupabaseClient; userId: string }
let admin: Ctx, qa: Ctx, dev: Ctx, outsider: Ctx
let orgId = '', projectId = '', issueId = ''
let stages: Record<string, string> = {}

test.describe.serial('API-level security', () => {
  test.beforeAll(async () => {
    if (!process.env.E2E_ADMIN_EMAIL) return
    ;[admin, qa, dev, outsider] = await Promise.all([apiClient('admin'), apiClient('qa'), apiClient('dev'), apiClient('outsider')])
    const { data: project } = await qa.client.from('projects').select('id, organization_id').eq('status', 'active').limit(1).single()
    projectId = project!.id
    orgId = project!.organization_id
    const { data: s } = await qa.client.from('workflow_stages').select('id, name').eq('project_id', projectId)
    stages = Object.fromEntries((s ?? []).map((x) => [x.name, x.id]))
    const { data: issue, error } = await qa.client.rpc('create_issue', {
      p_project: projectId, p_title: 'API security probe', p_description: 'Created by e2e', p_assignee: dev.userId,
    })
    expect(error).toBeNull()
    issueId = issue.id
  })
  test.beforeEach(() => requireAccounts())

  test('organization A data is invisible to organization B', async () => {
    const { data: issues } = await outsider.client.from('issues').select('id').eq('id', issueId)
    expect(issues).toEqual([])
    const { data: projects } = await outsider.client.from('projects').select('id').eq('id', projectId)
    expect(projects).toEqual([])
    const { error } = await outsider.client.rpc('create_issue', { p_project: projectId, p_title: 'Intrusion', p_description: 'x' })
    expect(error?.message).toMatch(/Project not found/)
    const { data: updated } = await outsider.client.from('issues').update({ title: 'pwned' }).eq('id', issueId).select('id')
    expect(updated ?? []).toEqual([])
  })

  test('a developer cannot promote themselves to admin', async () => {
    const { error: direct } = await dev.client.from('memberships').update({ role: 'admin' }).eq('user_id', dev.userId)
    expect(direct).not.toBeNull()
    const { error: rpc } = await dev.client.rpc('update_member_role', { p_org: orgId, p_user: dev.userId, p_role: 'admin' })
    expect(rpc?.message).toMatch(/Only admins/)
    const { data: me } = await dev.client.from('memberships').select('role').eq('user_id', dev.userId).eq('organization_id', orgId).single()
    expect(me?.role).toBe('developer')
  })

  test('stage cannot be changed outside the transition RPC, and invalid transitions fail', async () => {
    const { error: direct } = await qa.client.from('issues').update({ stage_id: stages['Closed'] }).eq('id', issueId)
    expect(direct).not.toBeNull()
    const { error: jump } = await qa.client.rpc('transition_issue', { p_issue: issueId, p_to_stage: stages['Closed'] })
    expect(jump?.message).toMatch(/not allowed/)
    const { error: ok } = await qa.client.rpc('transition_issue', { p_issue: issueId, p_to_stage: stages['Assigned'] })
    expect(ok).toBeNull()
  })

  test('developers cannot perform QA verification', async () => {
    for (const stage of ['In Development', 'Ready for QA']) {
      const { error } = await dev.client.rpc('transition_issue', { p_issue: issueId, p_to_stage: stages[stage] })
      expect(error).toBeNull()
    }
    const { error: qaOnly } = await dev.client.rpc('transition_issue', { p_issue: issueId, p_to_stage: stages['QA Testing'] })
    expect(qaOnly?.message).toMatch(/role is not allowed/)
    await qa.client.rpc('transition_issue', { p_issue: issueId, p_to_stage: stages['QA Testing'] })
    const { error: pass } = await dev.client.rpc('transition_issue', { p_issue: issueId, p_to_stage: stages['QA Passed'] })
    expect(pass).not.toBeNull()
    const { error: qaPass } = await qa.client.rpc('transition_issue', { p_issue: issueId, p_to_stage: stages['QA Passed'] })
    expect(qaPass).toBeNull()
  })

  test('issue history cannot be tampered with', async () => {
    const { data: rows } = await admin.client.from('issue_history').select('id, action').eq('issue_id', issueId)
    expect(rows!.map((r) => r.action)).toEqual(expect.arrayContaining(['created', 'assignee_changed', 'qa_passed']))
    for (const c of [admin, qa, dev]) {
      const { error: upd } = await c.client.from('issue_history').update({ new_value: 'x' }).eq('issue_id', issueId)
      expect(upd).not.toBeNull()
      const { error: del } = await c.client.from('issue_history').delete().eq('issue_id', issueId)
      expect(del).not.toBeNull()
    }
    const { count } = await admin.client.from('issue_history').select('id', { count: 'exact', head: true }).eq('issue_id', issueId)
    expect(count).toBe(rows!.length)
  })

  test('evidence files are private to authorized users', async () => {
    const path = `${orgId}/${projectId}/${issueId}/${Date.now()}-probe.png`
    const { error: up } = await qa.client.storage.from('qa-evidence').upload(path, PNG_1PX, { contentType: 'image/png' })
    expect(up).toBeNull()
    const { data: ok } = await dev.client.storage.from('qa-evidence').createSignedUrl(path, 60)
    expect(ok?.signedUrl).toBeTruthy()
    const { data: denied, error: deniedErr } = await outsider.client.storage.from('qa-evidence').createSignedUrl(path, 60)
    expect(denied?.signedUrl ?? null).toBeNull()
    expect(deniedErr).not.toBeNull()
    const { error: badType } = await qa.client.storage.from('qa-evidence')
      .upload(`${orgId}/${projectId}/${issueId}/${Date.now()}-x.html`, Buffer.from('<script>'), { contentType: 'text/html' })
    expect(badType).not.toBeNull()
    const { error: crossOrg } = await outsider.client.storage.from('qa-evidence')
      .upload(`${orgId}/${projectId}/${issueId}/${Date.now()}-evil.png`, PNG_1PX, { contentType: 'image/png' })
    expect(crossOrg).not.toBeNull()
    await qa.client.storage.from('qa-evidence').remove([path])
  })

  test.afterAll(async () => {
    if (issueId && qa) await qa.client.rpc('set_issue_archived', { p_issue: issueId, p_archived: true })
  })
})
