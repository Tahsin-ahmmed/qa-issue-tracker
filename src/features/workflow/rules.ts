import type { Issue, OrgRole, Project, WorkflowStage, WorkflowTransition } from '@/types/domain'

/**
 * Client-side mirror of public.transition_issue() validation. Used to show only
 * permitted transitions and to reject invalid Kanban drops before calling the
 * server. The server re-validates everything.
 */
export interface AllowedTransition {
  transition: WorkflowTransition
  stage: WorkflowStage
  requiresComment: boolean
}

export interface TransitionContext {
  issue: Pick<Issue, 'stage_id' | 'assignee_id' | 'reporter_id' | 'archived_at'>
  stages: WorkflowStage[]
  transitions: WorkflowTransition[]
  role: OrgRole | null | undefined
  userId: string | null | undefined
  project: Pick<Project, 'allow_developer_qa_verify'> | null | undefined
}

export type TransitionCheck = { ok: true; requiresComment: boolean } | { ok: false; reason: string }

export function checkTransition(ctx: TransitionContext, toStageId: string): TransitionCheck {
  const { issue, stages, transitions, role, userId, project } = ctx
  if (!role || !userId) return { ok: false, reason: 'You do not have access to this project.' }
  if (issue.archived_at) return { ok: false, reason: 'Archived issues cannot change stage.' }
  if (toStageId === issue.stage_id) return { ok: false, reason: 'The issue is already in this stage.' }

  const target = stages.find((s) => s.id === toStageId)
  if (!target) return { ok: false, reason: 'Target stage does not belong to this project.' }

  const transition = transitions.find((t) => t.from_stage_id === issue.stage_id && t.to_stage_id === toStageId)
  if (!transition) return { ok: false, reason: 'This transition is not allowed by the project workflow.' }

  if (role !== 'admin' && !transition.allowed_roles.includes(role)) {
    return { ok: false, reason: 'Your role is not allowed to perform this transition.' }
  }

  if (role === 'developer') {
    if (userId !== issue.assignee_id && userId !== issue.reporter_id) {
      return { ok: false, reason: 'Developers can only move issues assigned to them.' }
    }
    if (target.qa_outcome === 'passed' && !project?.allow_developer_qa_verify) {
      return { ok: false, reason: 'Developers cannot mark issues as QA Passed in this project.' }
    }
  }

  return { ok: true, requiresComment: transition.requires_comment || target.qa_outcome === 'failed' }
}

export function getAllowedTransitions(ctx: TransitionContext): AllowedTransition[] {
  const byId = new Map(ctx.stages.map((s) => [s.id, s]))
  return ctx.transitions
    .filter((t) => t.from_stage_id === ctx.issue.stage_id)
    .flatMap((t) => {
      const check = checkTransition(ctx, t.to_stage_id)
      const stage = byId.get(t.to_stage_id)
      return check.ok && stage ? [{ transition: t, stage, requiresComment: check.requiresComment }] : []
    })
    .sort((a, b) => a.stage.position - b.stage.position)
}

export function sortStages<T extends Pick<WorkflowStage, 'position' | 'name'>>(stages: T[]): T[] {
  return [...stages].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))
}
