/**
 * Database security & behaviour tests. Every assertion runs as a real
 * authenticated user context (role `authenticated` + JWT claims), so RLS
 * policies, column grants, triggers and RPC permission checks are exercised
 * exactly as they would be through PostgREST.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TestDb, type UserContext } from './harness'

interface Org { id: string; name: string }
interface Project { id: string; key: string; organization_id: string }
interface Issue { id: string; number: number; stage_id: string; project_id: string; verified_by: string | null }
interface Stage { id: string; name: string }

let db: TestDb
let adminA: UserContext, qaA: UserContext, devA: UserContext, dev2A: UserContext
let adminB: UserContext, outsider: UserContext
let orgA: Org, orgB: Org
let web: Project, api: Project, mob: Project
let stages: Record<string, string> // name -> id for WEB

async function stageMap(user: UserContext, projectId: string) {
  const rows = await user.query<Stage>('select id, name from public.workflow_stages where project_id = $1', [projectId])
  return Object.fromEntries(rows.map((s) => [s.name, s.id]))
}

async function createIssue(user: UserContext, projectId: string, extra: Record<string, unknown> = {}) {
  return user.rpc<Issue>('create_issue', {
    p_project: projectId,
    p_title: 'Login button does nothing',
    p_description: 'Clicking login has no effect',
    ...extra,
  })
}

beforeAll(async () => {
  db = await TestDb.create()
  adminA = await db.createUser('admin@a.test', { name: 'Admin A' })
  qaA = await db.createUser('qa@a.test', { name: 'QA A' })
  devA = await db.createUser('dev@a.test', { name: 'Dev A' })
  dev2A = await db.createUser('dev2@a.test', { name: 'Dev2 A' })
  adminB = await db.createUser('admin@b.test', { name: 'Admin B' })
  outsider = await db.createUser('nobody@c.test')

  orgA = await adminA.rpc<Org>('create_organization', { p_name: 'Org A' })
  orgB = await adminB.rpc<Org>('create_organization', { p_name: 'Org B' })
  web = await adminA.rpc<Project>('create_project', { p_org: orgA.id, p_name: 'Website', p_key: 'web' })
  api = await adminA.rpc<Project>('create_project', { p_org: orgA.id, p_name: 'Backend API', p_key: 'API' })
  mob = await adminB.rpc<Project>('create_project', { p_org: orgB.id, p_name: 'Mobile', p_key: 'MOB' })

  for (const [user, role] of [[qaA, 'qa'], [devA, 'developer'], [dev2A, 'developer']] as const) {
    const res = await adminA.rpc<{ status: string }>('invite_member', { p_org: orgA.id, p_email: user.email, p_role: role })
    expect(res.status).toBe('added')
  }
  stages = await stageMap(adminA, web.id)
})

afterAll(async () => {
  await db?.close()
})

describe('organizations & membership', () => {
  it('makes the creator an admin of the new organization', async () => {
    const m = await adminA.one<{ role: string }>(
      'select role from public.memberships where organization_id = $1 and user_id = $2', [orgA.id, adminA.id])
    expect(m.role).toBe('admin')
  })

  it('isolates organizations from each other', async () => {
    const seenByA = await adminA.query<Org>('select id from public.organizations')
    expect(seenByA.map((o) => o.id)).toEqual([orgA.id])
    const seenByB = await adminB.query('select id from public.projects where organization_id = $1', [orgA.id])
    expect(seenByB).toHaveLength(0)
    const membersSeenByB = await adminB.query('select * from public.memberships where organization_id = $1', [orgA.id])
    expect(membersSeenByB).toHaveLength(0)
    const profilesSeenByB = await adminB.query('select * from public.profiles where id = $1', [qaA.id])
    expect(profilesSeenByB).toHaveLength(0)
  })

  it('gives anonymous clients no table access', async () => {
    await expect(db.anon().query('select * from public.issues')).rejects.toThrow(/permission denied/)
    await expect(db.anon().query('select * from public.organizations')).rejects.toThrow(/permission denied/)
  })

  it('prevents a developer from promoting themselves to admin', async () => {
    await expect(
      devA.query(`update public.memberships set role = 'admin' where user_id = $1`, [devA.id]),
    ).rejects.toThrow(/permission denied/)
    await expect(
      devA.rpc('update_member_role', { p_org: orgA.id, p_user: devA.id, p_role: 'admin' }),
    ).rejects.toThrow(/Only admins/)
    await expect(
      devA.query(`insert into public.memberships (organization_id, user_id, role) values ($1, $2, 'admin')`, [orgB.id, devA.id]),
    ).rejects.toThrow(/permission denied/)
  })

  it('lets admins change roles but never removes the last admin', async () => {
    await adminA.rpc('update_member_role', { p_org: orgA.id, p_user: dev2A.id, p_role: 'qa' })
    await adminA.rpc('update_member_role', { p_org: orgA.id, p_user: dev2A.id, p_role: 'developer' })
    await expect(
      adminA.rpc('update_member_role', { p_org: orgA.id, p_user: adminA.id, p_role: 'qa' }),
    ).rejects.toThrow(/at least one admin/)
    await expect(adminA.rpc('remove_member', { p_org: orgA.id, p_user: adminA.id })).rejects.toThrow(/at least one admin/)
  })

  it('does not let non-admins invite or remove members', async () => {
    await expect(
      qaA.rpc('invite_member', { p_org: orgA.id, p_email: 'x@y.test', p_role: 'admin' }),
    ).rejects.toThrow(/Only admins/)
    await expect(qaA.rpc('remove_member', { p_org: orgA.id, p_user: devA.id })).rejects.toThrow(/Only admins/)
    await expect(adminB.rpc('remove_member', { p_org: orgA.id, p_user: devA.id })).rejects.toThrow(/Only admins/)
  })

  it('only lets a confirmed email claim an invitation', async () => {
    const res = await adminA.rpc<{ status: string }>('invite_member', { p_org: orgA.id, p_email: 'New.Person@A.test', p_role: 'qa' })
    expect(res.status).toBe('invited')
    const newbie = await db.createUser('new.person@a.test', { confirmed: false })
    expect(await newbie.query('select * from public.organizations')).toHaveLength(0)
    expect(await newbie.rpc('accept_pending_invitations')).toBe(0)
    await db.admin('update auth.users set email_confirmed_at = now() where id = $1', [newbie.id])
    const m = await newbie.one<{ role: string }>('select role from public.memberships where organization_id = $1 and user_id = $2', [orgA.id, newbie.id])
    expect(m.role).toBe('qa')
    await adminA.rpc('remove_member', { p_org: orgA.id, p_user: newbie.id })
  })
})

describe('projects & workflow defaults', () => {
  it('seeds every new project with the default QA workflow', async () => {
    const rows = await qaA.query<{ name: string; is_initial: boolean }>(
      'select name, is_initial from public.workflow_stages where project_id = $1 order by position', [web.id])
    expect(rows.map((r) => r.name)).toEqual([
      'Reported', 'Assigned', 'In Development', 'Ready for QA', 'QA Testing', 'QA Failed', 'QA Passed', 'Closed',
    ])
    expect(rows.filter((r) => r.is_initial).map((r) => r.name)).toEqual(['Reported'])
    const transitions = await qaA.query('select * from public.workflow_transitions where project_id = $1', [web.id])
    expect(transitions).toHaveLength(16) // 9 forward + 7 one-step backward
    expect(web.key).toBe('WEB')
  })

  it('restricts project creation to admins and rejects duplicate keys', async () => {
    await expect(qaA.rpc('create_project', { p_org: orgA.id, p_name: 'X', p_key: 'XX' })).rejects.toThrow(/Only admins/)
    await expect(adminB.rpc('create_project', { p_org: orgA.id, p_name: 'Sneaky', p_key: 'SNK' })).rejects.toThrow(/Only admins/)
    await expect(adminA.rpc('create_project', { p_org: orgA.id, p_name: 'Web 2', p_key: 'WEB' })).rejects.toThrow(/already exists/)
  })

  it('does not let non-admins change workflow configuration', async () => {
    await expect(
      qaA.query(`insert into public.workflow_stages (project_id, name) values ($1, 'Hack')`, [web.id]),
    ).rejects.toThrow(/row-level security/)
    const updated = await devA.query(`update public.workflow_stages set name = 'Hacked' where project_id = $1 returning id`, [web.id])
    expect(updated).toHaveLength(0)
    await expect(devA.rpc('set_initial_stage', { p_stage: stages['Closed'] })).rejects.toThrow(/Only admins/)
  })

  it('enforces members_only projects for non-admins', async () => {
    await adminA.query('update public.projects set members_only = true where id = $1', [api.id])
    expect(await devA.query('select id from public.projects where id = $1', [api.id])).toHaveLength(0)
    await expect(createIssue(devA, api.id)).rejects.toThrow(/Project not found/)
    await adminA.query('insert into public.project_members (project_id, organization_id, user_id) values ($1, $2, $3)',
      [api.id, orgA.id, devA.id])
    expect(await devA.query('select id from public.projects where id = $1', [api.id])).toHaveLength(1)
    await adminA.query('update public.projects set members_only = false where id = $1', [api.id])
  })
})

describe('issues', () => {
  let issue: Issue

  it('creates issues with sequential, per-project identifiers', async () => {
    issue = await createIssue(qaA, web.id, { p_priority: 'high', p_severity: 'critical', p_assignee: devA.id })
    const second = await createIssue(qaA, web.id)
    const apiIssue = await createIssue(qaA, api.id)
    expect(issue.number).toBe(1)
    expect(second.number).toBe(2)
    expect(apiIssue.number).toBe(1)
    const row = await qaA.one<{ issue_key: string; stage_name: string; reporter_id: string }>(
      'select issue_key, stage_name, reporter_id from public.issue_list where id = $1', [issue.id])
    expect(row).toMatchObject({ issue_key: 'WEB-0001', stage_name: 'Reported', reporter_id: qaA.id })
  })

  it('never duplicates issue numbers under concurrent creation', async () => {
    const created = await Promise.all(Array.from({ length: 12 }, () => createIssue(qaA, web.id)))
    const numbers = created.map((i) => i.number)
    expect(new Set(numbers).size).toBe(12)
    const all = await qaA.query<{ number: number }>('select number from public.issues where project_id = $1', [web.id])
    expect(new Set(all.map((r) => r.number)).size).toBe(all.length)
  })

  it('rejects assignees from another organization', async () => {
    await expect(createIssue(qaA, web.id, { p_assignee: adminB.id })).rejects.toThrow(/assignee must be a member/)
    await expect(
      qaA.query('update public.issues set assignee_id = $1 where id = $2', [outsider.id, issue.id]),
    ).rejects.toThrow(/assignee must be a member/)
  })

  it('rejects labels from another project', async () => {
    const [mobLabel] = await adminB.query<{ id: string }>('select id from public.labels where project_id = $1 limit 1', [mob.id])
    const [apiLabel] = await adminA.query<{ id: string }>('select id from public.labels where project_id = $1 limit 1', [api.id])
    await expect(createIssue(qaA, web.id, { p_label_ids: [apiLabel.id] })).rejects.toThrow(/do not belong/)
    await expect(qaA.rpc('set_issue_labels', { p_issue: issue.id, p_label_ids: [mobLabel.id] })).rejects.toThrow(/do not belong/)
  })

  it('adds and removes labels with history', async () => {
    const labels = await qaA.query<{ id: string; name: string }>('select id, name from public.labels where project_id = $1 order by name', [web.id])
    await qaA.rpc('set_issue_labels', { p_issue: issue.id, p_label_ids: [labels[0].id, labels[1].id] })
    await qaA.rpc('set_issue_labels', { p_issue: issue.id, p_label_ids: [labels[1].id] })
    const row = await qaA.one<{ label_ids: string[] }>('select label_ids from public.issue_list where id = $1', [issue.id])
    expect(row.label_ids).toEqual([labels[1].id])
    const history = await qaA.query<{ action: string }>(
      `select action from public.issue_history where issue_id = $1 and action like 'label_%' order by id`, [issue.id])
    expect(history.map((h) => h.action)).toEqual(['label_added', 'label_added', 'label_removed'])
  })

  it('records field edits in history via trigger', async () => {
    await qaA.query(`update public.issues set title = 'Login button unresponsive', priority = 'critical' where id = $1`, [issue.id])
    const history = await qaA.query<{ action: string; old_value: string; new_value: string; actor_id: string }>(
      `select action, old_value, new_value, actor_id from public.issue_history
       where issue_id = $1 and action in ('title_changed', 'priority_changed') order by id`, [issue.id])
    expect(history).toEqual([
      { action: 'title_changed', old_value: 'Login button does nothing', new_value: 'Login button unresponsive', actor_id: qaA.id },
      { action: 'priority_changed', old_value: 'high', new_value: 'critical', actor_id: qaA.id },
    ])
  })

  it('blocks direct stage, number and reporter changes', async () => {
    await expect(
      qaA.query('update public.issues set stage_id = $1 where id = $2', [stages['Closed'], issue.id]),
    ).rejects.toThrow(/permission denied/)
    await expect(qaA.query('update public.issues set number = 99 where id = $1', [issue.id])).rejects.toThrow(/permission denied/)
    await expect(qaA.query('update public.issues set reporter_id = $1 where id = $2', [devA.id, issue.id])).rejects.toThrow(/permission denied/)
    await expect(
      qaA.query(`insert into public.issues (organization_id, project_id, number, title, description, stage_id)
                 values ($1, $2, 500, 'Forged', 'x', $3)`, [orgA.id, web.id, stages['Reported']]),
    ).rejects.toThrow(/permission denied/)
    await expect(qaA.query('delete from public.issues where id = $1', [issue.id])).rejects.toThrow(/permission denied/)
  })

  it('limits developers to editing their own issues', async () => {
    const other = await createIssue(qaA, web.id, { p_assignee: dev2A.id })
    const none = await devA.query(`update public.issues set title = 'Not mine' where id = $1 returning id`, [other.id])
    expect(none).toHaveLength(0)
    const mine = await devA.query(`update public.issues set environment = 'Chrome 130' where id = $1 returning id`, [issue.id])
    expect(mine).toHaveLength(1)
  })

  it('respects the project setting that disables developer issue creation', async () => {
    await adminA.query('update public.projects set allow_developer_create_issues = false where id = $1', [web.id])
    await expect(createIssue(devA, web.id)).rejects.toThrow(/Developers cannot create issues/)
    await adminA.query('update public.projects set allow_developer_create_issues = true where id = $1', [web.id])
    const ok = await createIssue(devA, web.id)
    expect(ok.number).toBeGreaterThan(0)
  })

  it('denies cross-organization reads and writes', async () => {
    expect(await adminB.query('select * from public.issues where project_id = $1', [web.id])).toHaveLength(0)
    expect(await adminB.query('select * from public.issue_list where project_id = $1', [web.id])).toHaveLength(0)
    await expect(createIssue(adminB, web.id)).rejects.toThrow(/Project not found/)
    expect(await adminB.query(`update public.issues set title = 'pwned' where id = $1 returning id`, [issue.id])).toHaveLength(0)
    await expect(adminB.rpc('transition_issue', { p_issue: issue.id, p_to_stage: stages['Assigned'] })).rejects.toThrow(/Issue not found/)
    await expect(adminB.rpc('set_issue_archived', { p_issue: issue.id, p_archived: true })).rejects.toThrow(/Issue not found/)
  })

  it('notifies the assignee', async () => {
    const notes = await devA.query<{ action: string; issue_id: string }>(
      `select action, issue_id from public.notifications where issue_id = $1`, [issue.id])
    expect(notes.some((n) => n.action === 'assignee_changed')).toBe(true)
    expect(await qaA.query('select * from public.notifications where user_id = $1', [devA.id])).toHaveLength(0)
  })
})

describe('workflow transitions', () => {
  let issue: Issue

  beforeAll(async () => {
    issue = await createIssue(qaA, web.id, { p_assignee: devA.id, p_title: 'Checkout total is wrong' })
  })

  const move = (user: UserContext, stage: string, comment?: string) =>
    user.rpc<Issue>('transition_issue', { p_issue: issue.id, p_to_stage: stages[stage], p_comment: comment ?? null })

  it('rejects transitions that are not configured', async () => {
    await expect(move(qaA, 'Closed')).rejects.toThrow(/not allowed by the project workflow/)
    await expect(move(qaA, 'QA Passed')).rejects.toThrow(/not allowed by the project workflow/)
  })

  it('lets admins move to any stage of the project, but not QA', async () => {
    const other = await createIssue(qaA, web.id, { p_title: 'Admin correction target' })
    const moveOther = (user: UserContext, stage: string, comment?: string) =>
      user.rpc<Issue>('transition_issue', { p_issue: other.id, p_to_stage: stages[stage], p_comment: comment ?? null })
    await expect(moveOther(qaA, 'Closed')).rejects.toThrow(/not allowed by the project workflow/)
    expect((await moveOther(adminA, 'Closed')).stage_id).toBe(stages['Closed'])
    await expect(moveOther(adminA, 'QA Failed')).rejects.toThrow(/comment explaining/)
    expect((await moveOther(adminA, 'QA Failed', 'Still broken on Safari')).stage_id).toBe(stages['QA Failed'])
  })

  it('rejects target stages from another project', async () => {
    const apiStages = await stageMap(adminA, api.id)
    await expect(
      qaA.rpc('transition_issue', { p_issue: issue.id, p_to_stage: apiStages['Assigned'] }),
    ).rejects.toThrow(/does not belong to this project/)
  })

  it('stops developers moving issues that are not assigned to them', async () => {
    await expect(move(dev2A, 'Assigned')).rejects.toThrow(/assigned to them/)
  })

  it('lets the assigned developer move the issue to Ready for QA', async () => {
    await move(qaA, 'Assigned')
    await move(devA, 'In Development')
    const ready = await move(devA, 'Ready for QA')
    expect(ready.stage_id).toBe(stages['Ready for QA'])
  })

  it('allows moving one step backward and forward again', async () => {
    const back = await move(devA, 'In Development')
    expect(back.stage_id).toBe(stages['In Development'])
    const history = await qaA.query<{ action: string }>(
      "select action from public.issue_history where issue_id = $1 and action = 'stage_changed'", [issue.id])
    expect(history.length).toBeGreaterThanOrEqual(4)
    await move(devA, 'Ready for QA')
  })

  it('reserves QA-only transitions for QA/admin roles', async () => {
    await expect(move(devA, 'QA Testing')).rejects.toThrow(/role is not allowed/)
    await move(qaA, 'QA Testing')
  })

  it('requires a reason to fail QA and records it', async () => {
    await expect(move(qaA, 'QA Failed')).rejects.toThrow(/comment explaining this transition is required/)
    await move(qaA, 'QA Failed', 'Total still excludes tax')
    const h = await qaA.one<{ action: string; metadata: { reason: string } }>(
      `select action, metadata from public.issue_history where issue_id = $1 and action = 'qa_failed'`, [issue.id])
    expect(h.metadata.reason).toBe('Total still excludes tax')
    const c = await qaA.one<{ body: string; author_id: string }>(
      'select body, author_id from public.comments where issue_id = $1', [issue.id])
    expect(c).toEqual({ body: 'Total still excludes tax', author_id: qaA.id })
  })

  it('prevents developers from QA verification unless the project allows it', async () => {
    await move(devA, 'In Development')
    await move(devA, 'Ready for QA')
    await move(qaA, 'QA Testing')
    // Even if an admin opens the transition to developers, the project setting still applies.
    await adminA.query(`update public.workflow_transitions set allowed_roles = '{admin,qa,developer}'
                        where from_stage_id = $1 and to_stage_id = $2`, [stages['QA Testing'], stages['QA Passed']])
    await expect(move(devA, 'QA Passed')).rejects.toThrow(/cannot mark issues as QA Passed/)
    await adminA.query(`update public.workflow_transitions set allowed_roles = '{admin,qa}'
                        where from_stage_id = $1 and to_stage_id = $2`, [stages['QA Testing'], stages['QA Passed']])
  })

  it('records the verifier when QA passes', async () => {
    const passed = await move(qaA, 'QA Passed')
    expect(passed.verified_by).toBe(qaA.id)
    const h = await qaA.query<{ action: string; actor_id: string }>(
      `select action, actor_id from public.issue_history where issue_id = $1 and action = 'qa_passed'`, [issue.id])
    expect(h).toEqual([{ action: 'qa_passed', actor_id: qaA.id }])
  })

  it('records reopening in history', async () => {
    await move(qaA, 'Closed')
    await expect(move(devA, 'Reported', 'still broken')).rejects.toThrow(/role is not allowed/)
    await expect(move(qaA, 'Reported')).rejects.toThrow(/comment/)
    const reopened = await move(qaA, 'Reported', 'Regressed in build 1.4.2')
    expect(reopened.verified_by).toBeNull()
    const h = await qaA.one<{ old_value: string; new_value: string }>(
      `select old_value, new_value from public.issue_history where issue_id = $1 and action = 'reopened'`, [issue.id])
    expect(h).toEqual({ old_value: 'Closed', new_value: 'Reported' })
  })

  it('blocks transitions on archived issues and restricts archiving', async () => {
    await expect(devA.rpc('set_issue_archived', { p_issue: issue.id, p_archived: true })).rejects.toThrow(/permission to archive/)
    await qaA.rpc('set_issue_archived', { p_issue: issue.id, p_archived: true })
    await expect(move(qaA, 'Assigned')).rejects.toThrow(/Archived issues/)
    await qaA.rpc('set_issue_archived', { p_issue: issue.id, p_archived: false })
    const actions = await qaA.query<{ action: string }>(
      `select action from public.issue_history where issue_id = $1 and action in ('archived', 'restored') order by id`, [issue.id])
    expect(actions.map((a) => a.action)).toEqual(['archived', 'restored'])
  })
})

describe('issue history is tamper-proof', () => {
  it('rejects inserts, updates and deletes from every application role', async () => {
    const [h] = await adminA.query<{ id: number; issue_id: string }>('select id, issue_id from public.issue_history limit 1')
    for (const user of [adminA, qaA, devA]) {
      await expect(user.query(`update public.issue_history set new_value = 'x' where id = $1`, [h.id])).rejects.toThrow(/permission denied/)
      await expect(user.query('delete from public.issue_history where id = $1', [h.id])).rejects.toThrow(/permission denied/)
      await expect(
        user.query(`insert into public.issue_history (issue_id, project_id, organization_id, action) values ($1, $2, $3, 'created')`,
          [h.issue_id, web.id, orgA.id]),
      ).rejects.toThrow(/permission denied/)
    }
    expect(await adminB.query('select * from public.issue_history where project_id = $1', [web.id])).toHaveLength(0)
  })

  it('blocks tampering even from code running as the table owner on behalf of a user', async () => {
    await db.admin(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify({ sub: qaA.id, role: 'authenticated' })])
    await expect(db.admin('delete from public.issue_history')).rejects.toThrow(/append-only/)
    await db.admin(`select set_config('request.jwt.claims', '', false)`)
  })
})

describe('comments', () => {
  let issueId: string

  beforeAll(async () => {
    issueId = (await createIssue(qaA, web.id, { p_assignee: devA.id })).id
  })

  it('attributes comments to the authenticated user, ignoring spoofing', async () => {
    await expect(
      devA.query('insert into public.comments (issue_id, body, author_id) values ($1, $2, $3)', [issueId, 'hi', qaA.id]),
    ).rejects.toThrow(/permission denied/)
    const c = await devA.one<{ author_id: string }>(
      'insert into public.comments (issue_id, body) values ($1, $2) returning author_id', [issueId, 'Looking into it'])
    expect(c.author_id).toBe(devA.id)
  })

  it('lets authors edit only their own comments', async () => {
    const [c] = await devA.query<{ id: string }>('select id from public.comments where issue_id = $1', [issueId])
    expect(await qaA.query(`update public.comments set body = 'edited' where id = $1 returning id`, [c.id])).toHaveLength(0)
    const edited = await devA.one<{ edited_at: string | null }>(
      `update public.comments set body = 'Fixed in 1.2' where id = $1 returning edited_at`, [c.id])
    expect(edited.edited_at).not.toBeNull()
    expect(await qaA.query('delete from public.comments where id = $1 returning id', [c.id])).toHaveLength(0)
  })

  it('hides comments from other organizations', async () => {
    expect(await adminB.query('select * from public.comments where issue_id = $1', [issueId])).toHaveLength(0)
    await expect(
      adminB.query('insert into public.comments (issue_id, body) values ($1, $2)', [issueId, 'spam']),
    ).rejects.toThrow(/row-level security/)
  })
})

describe('attachments & storage', () => {
  let issue: Issue
  let path: string

  beforeAll(async () => {
    issue = await createIssue(qaA, web.id, { p_assignee: devA.id })
    path = `${orgA.id}/${web.id}/${issue.id}/screenshot-1.png`
  })

  it('accepts http(s) evidence links and blocks unsafe schemes', async () => {
    const ok = await qaA.one<{ uploaded_by: string; organization_id: string }>(
      `insert into public.attachments (issue_id, kind, url, title) values ($1, 'link', $2, 'Loom recording')
       returning uploaded_by, organization_id`, [issue.id, 'https://www.loom.com/share/abc123'])
    expect(ok).toEqual({ uploaded_by: qaA.id, organization_id: orgA.id })
    for (const bad of ['javascript:alert(1)', 'data:text/html;base64,PHNjcmlwdD4=', 'file:///etc/passwd', 'ftp://x.test/a']) {
      await expect(
        qaA.query(`insert into public.attachments (issue_id, kind, url) values ($1, 'link', $2)`, [issue.id, bad]),
      ).rejects.toThrow()
    }
  })

  it('validates file metadata: path, MIME type and size', async () => {
    const insert = (p: string, mime: string, size: number) =>
      qaA.query(`insert into public.attachments (issue_id, kind, storage_path, file_name, mime_type, size_bytes)
                 values ($1, 'file', $2, 'f', $3, $4) returning id`, [issue.id, p, mime, size])
    await expect(insert(`${orgB.id}/${mob.id}/${issue.id}/x.png`, 'image/png', 100)).rejects.toThrow(/storage path/)
    await expect(insert(`${orgA.id}/${web.id}/${issue.id}/../../x.png`, 'image/png', 100)).rejects.toThrow(/storage path/)
    await expect(insert(path, 'application/x-msdownload', 100)).rejects.toThrow(/attachments_kind_shape/)
    await expect(insert(path, 'image/png', 26214401)).rejects.toThrow(/attachments_kind_shape/)
    expect(await insert(path, 'image/png', 2048)).toHaveLength(1)
  })

  it('only lets authorized users upload and read evidence objects', async () => {
    const upload = (user: UserContext, name: string) =>
      user.query(`insert into storage.objects (bucket_id, name, owner_id) values ('qa-evidence', $1, $2) returning id`, [name, user.id])
    expect(await upload(qaA, path)).toHaveLength(1)
    await expect(upload(adminB, `${orgA.id}/${web.id}/${issue.id}/evil.png`)).rejects.toThrow(/row-level security/)
    await expect(upload(qaA, `${orgA.id}/${web.id}/not-a-uuid/evil.png`)).rejects.toThrow(/row-level security/)
    await expect(upload(qaA, `${orgA.id}/${web.id}/${issue.id}/nested/evil.png`)).rejects.toThrow(/row-level security/)
    expect(await devA.query(`select name from storage.objects where name = $1`, [path])).toHaveLength(1)
    expect(await adminB.query(`select name from storage.objects where name = $1`, [path])).toHaveLength(0)
    expect(await outsider.query(`select name from storage.objects where bucket_id = 'qa-evidence'`)).toHaveLength(0)
  })

  it('only lets the uploader or an admin delete evidence', async () => {
    expect(await devA.query(`delete from storage.objects where name = $1 returning id`, [path])).toHaveLength(0)
    expect(await devA.query(`delete from public.attachments where storage_path = $1 returning id`, [path])).toHaveLength(0)
    expect(await adminA.query(`delete from public.attachments where storage_path = $1 returning id`, [path])).toHaveLength(1)
    expect(await adminA.query(`delete from storage.objects where name = $1 returning id`, [path])).toHaveLength(1)
    const h = await qaA.query<{ action: string }>(
      `select action from public.issue_history where issue_id = $1 and action like 'attachment_%' order by id`, [issue.id])
    expect(h.map((x) => x.action)).toEqual(['attachment_added', 'attachment_added', 'attachment_removed'])
  })

  it('keeps the evidence bucket private', async () => {
    const [bucket] = await db.admin<{ public: boolean; file_size_limit: number }>(
      `select public, file_size_limit from storage.buckets where id = 'qa-evidence'`)
    expect(bucket).toEqual({ public: false, file_size_limit: 26214400 })
  })
})

describe('dashboard statistics', () => {
  it('aggregates only real, accessible records', async () => {
    const stats = await qaA.rpc<{ totals: Record<string, number>; by_stage: { name: string; count: number }[] }>(
      'dashboard_stats', { p_org: orgA.id, p_project: web.id })
    const [{ count }] = await qaA.query<{ count: number }>(
      'select count(*)::int as count from public.issues where project_id = $1 and archived_at is null', [web.id])
    expect(stats.totals.total).toBe(count)
    expect(stats.by_stage.reduce((n, s) => n + s.count, 0)).toBe(count)
    await expect(adminB.rpc('dashboard_stats', { p_org: orgA.id })).rejects.toThrow(/Organization not found/)
  })
})
