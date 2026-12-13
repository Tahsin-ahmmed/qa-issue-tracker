import { describe, expect, it } from 'vitest'
import type { WorkflowStage, WorkflowTransition } from '@/types/domain'
import { checkTransition, getAllowedTransitions, getStageOptions, shortReason, sortStages, type TransitionContext } from './rules'

const stage = (id: string, position: number, extra: Partial<WorkflowStage> = {}): WorkflowStage => ({
  id, project_id: 'p', name: id, color: '#000000', position, category: 'open',
  is_initial: false, is_terminal: false, is_qa_queue: false, qa_outcome: null, ...extra,
})
const t = (from: string, to: string, roles: WorkflowTransition['allowed_roles'] = ['admin', 'qa', 'developer'], requires_comment = false): WorkflowTransition =>
  ({ id: `${from}-${to}`, project_id: 'p', from_stage_id: from, to_stage_id: to, allowed_roles: roles, requires_comment })

const stages = [
  stage('reported', 0, { is_initial: true }), stage('dev', 1, { category: 'in_progress' }), stage('ready', 2, { is_qa_queue: true }),
  stage('testing', 3), stage('failed', 4, { qa_outcome: 'failed' }), stage('passed', 5, { qa_outcome: 'passed', category: 'done' }),
  stage('closed', 6, { is_terminal: true, category: 'done' }),
]
const transitions = [
  t('reported', 'dev'), t('dev', 'ready'), t('ready', 'testing', ['admin', 'qa']),
  t('testing', 'passed', ['admin', 'qa', 'developer']), t('testing', 'failed', ['admin', 'qa']),
  t('closed', 'reported', ['admin', 'qa'], true),
]

const ctx = (over: Partial<TransitionContext> & { stage_id?: string } = {}): TransitionContext => ({
  issue: { stage_id: over.stage_id ?? 'reported', assignee_id: 'dev1', reporter_id: 'qa1', archived_at: null, ...over.issue },
  stages, transitions, role: 'qa', userId: 'qa1', project: { allow_developer_qa_verify: false }, ...over,
})

describe('checkTransition', () => {
  it('allows configured transitions', () => {
    expect(checkTransition(ctx(), 'dev')).toEqual({ ok: true, requiresComment: false })
  })
  it('rejects transitions missing from the workflow', () => {
    expect(checkTransition(ctx(), 'closed')).toMatchObject({ ok: false, reason: expect.stringMatching(/not allowed/) })
  })
  it('rejects unknown and same stages', () => {
    expect(checkTransition(ctx(), 'nope')).toMatchObject({ ok: false })
    expect(checkTransition(ctx(), 'reported')).toMatchObject({ ok: false, reason: expect.stringMatching(/already/) })
  })
  it('enforces allowed roles, except for admins', () => {
    const dev = ctx({ stage_id: 'ready', role: 'developer', userId: 'dev1' })
    expect(checkTransition(dev, 'testing')).toMatchObject({ ok: false, reason: expect.stringMatching(/role/) })
    expect(checkTransition({ ...dev, role: 'admin', userId: 'adm' }, 'testing').ok).toBe(true)
  })
  it('limits developers to issues assigned to or reported by them', () => {
    expect(checkTransition(ctx({ role: 'developer', userId: 'dev2' }), 'dev')).toMatchObject({ ok: false, reason: expect.stringMatching(/assigned/) })
    expect(checkTransition(ctx({ role: 'developer', userId: 'dev1' }), 'dev').ok).toBe(true)
  })
  it('blocks developer QA verification unless the project allows it', () => {
    const dev = ctx({ stage_id: 'testing', role: 'developer', userId: 'dev1' })
    expect(checkTransition(dev, 'passed')).toMatchObject({ ok: false, reason: expect.stringMatching(/QA Passed/) })
    expect(checkTransition({ ...dev, project: { allow_developer_qa_verify: true } }, 'passed').ok).toBe(true)
  })
  it('requires a comment for QA failure and configured transitions', () => {
    expect(checkTransition(ctx({ stage_id: 'testing' }), 'failed')).toEqual({ ok: true, requiresComment: true })
    expect(checkTransition(ctx({ stage_id: 'closed' }), 'reported')).toEqual({ ok: true, requiresComment: true })
  })
  it('lets admins move to any stage, still requiring a reason for QA failure', () => {
    const admin = ctx({ role: 'admin', userId: 'adm' })
    expect(checkTransition(admin, 'closed')).toEqual({ ok: true, requiresComment: false })
    expect(checkTransition(admin, 'failed')).toEqual({ ok: true, requiresComment: true })
    expect(getStageOptions(admin).every((o) => o.check.ok)).toBe(true)
    expect(getStageOptions(ctx()).find((o) => o.stage.id === 'closed')?.check).toMatchObject({ ok: false })
  })
  it('rejects archived issues and unauthenticated users', () => {
    expect(checkTransition(ctx({ issue: { stage_id: 'reported', assignee_id: null, reporter_id: null, archived_at: '2026-01-01' } }), 'dev').ok).toBe(false)
    expect(checkTransition(ctx({ role: null }), 'dev').ok).toBe(false)
  })
})

describe('shortReason', () => {
  it('maps server reasons to compact labels', () => {
    expect(shortReason('This transition is not allowed by the project workflow.')).toBe('not in workflow')
    expect(shortReason('Your role is not allowed to perform this transition.')).toBe('QA / admin only')
    expect(shortReason('Developers can only move issues assigned to them.')).toBe('not assigned to you')
  })
})

describe('getAllowedTransitions', () => {
  it('lists only permitted targets, in stage order', () => {
    expect(getAllowedTransitions(ctx({ stage_id: 'testing' })).map((a) => a.stage.id)).toEqual(['failed', 'passed'])
    expect(getAllowedTransitions(ctx({ stage_id: 'testing', role: 'developer', userId: 'dev1' }))).toEqual([])
  })
})

describe('sortStages', () => {
  it('orders by position then name', () => {
    expect(sortStages([stage('b', 1), stage('a', 1), stage('c', 0)]).map((s) => s.id)).toEqual(['c', 'a', 'b'])
  })
})
