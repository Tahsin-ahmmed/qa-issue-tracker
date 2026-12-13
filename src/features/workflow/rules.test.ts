import { describe, expect, it } from 'vitest'
import type { WorkflowStage } from '@/types/domain'
import { checkTransition, getAllowedTransitions, getStageOptions, shortReason, sortStages, type TransitionContext } from './rules'

const stage = (id: string, position: number, extra: Partial<WorkflowStage> = {}): WorkflowStage => ({
  id, project_id: 'p', name: id, color: '#000000', position, category: 'open',
  is_initial: false, is_terminal: false, is_qa_queue: false, qa_outcome: null, ...extra,
})

const stages = [
  stage('reported', 0, { is_initial: true }), stage('dev', 1, { category: 'in_progress' }), stage('ready', 2, { is_qa_queue: true }),
  stage('testing', 3), stage('failed', 4, { qa_outcome: 'failed' }), stage('passed', 5, { qa_outcome: 'passed', category: 'done' }),
  stage('closed', 6, { is_terminal: true, category: 'done' }),
]

const ctx = (over: Partial<TransitionContext> & { stage_id?: string } = {}): TransitionContext => ({
  issue: { stage_id: over.stage_id ?? 'reported', archived_at: null, ...over.issue },
  stages, role: 'developer', userId: 'dev1', ...over,
})

describe('checkTransition', () => {
  it('lets any member move to any other stage, whatever their role', () => {
    for (const role of ['admin', 'qa', 'developer'] as const) {
      expect(checkTransition(ctx({ role }), 'closed')).toEqual({ ok: true, requiresComment: false })
      expect(checkTransition(ctx({ role, stage_id: 'closed' }), 'reported')).toEqual({ ok: true, requiresComment: false })
      expect(checkTransition(ctx({ role, stage_id: 'testing' }), 'passed').ok).toBe(true)
    }
  })
  it('requires a reason for QA failure', () => {
    expect(checkTransition(ctx({ stage_id: 'testing' }), 'failed')).toEqual({ ok: true, requiresComment: true })
  })
  it('rejects unknown and same stages', () => {
    expect(checkTransition(ctx(), 'nope')).toMatchObject({ ok: false })
    expect(checkTransition(ctx(), 'reported')).toMatchObject({ ok: false, reason: expect.stringMatching(/already/) })
  })
  it('rejects archived issues and non-members', () => {
    expect(checkTransition(ctx({ issue: { stage_id: 'reported', archived_at: '2026-01-01' } }), 'dev').ok).toBe(false)
    expect(checkTransition(ctx({ role: null }), 'dev').ok).toBe(false)
  })
})

describe('getStageOptions / getAllowedTransitions', () => {
  it('lists every other stage in order', () => {
    expect(getStageOptions(ctx()).map((o) => o.stage.id)).toEqual(['dev', 'ready', 'testing', 'failed', 'passed', 'closed'])
    expect(getAllowedTransitions(ctx({ stage_id: 'testing' })).map((a) => a.stage.id)).toEqual(['reported', 'dev', 'ready', 'failed', 'passed', 'closed'])
    expect(getAllowedTransitions(ctx({ issue: { stage_id: 'reported', archived_at: '2026-01-01' } }))).toEqual([])
  })
})

describe('shortReason', () => {
  it('maps reasons to compact labels', () => {
    expect(shortReason('Archived issues cannot change stage.')).toBe('archived')
    expect(shortReason('You do not have access to this project.')).toBe('not allowed')
  })
})

describe('sortStages', () => {
  it('orders by position then name', () => {
    expect(sortStages([stage('b', 1), stage('a', 1), stage('c', 0)]).map((s) => s.id)).toEqual(['c', 'a', 'b'])
  })
})
