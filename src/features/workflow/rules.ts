import type { Issue, OrgRole, Project, WorkflowStage, WorkflowTransition } from '@/types/domain'

/**
 * Client-side mirror of public.transition_issue() validation. Used to show only
 * permitted transitions and to reject invalid Kanban drops before calling the
 * server. The server re-validates everything.
 */
export interface AllowedTransition {
  /** Undefined when an admin moves outside the configured workflow. */
  transition?: WorkflowTransition
  stage: WorkflowStage
  requiresComment: boolean
}

export interface StageOption {
  stage: WorkflowStage
  check: TransitionCheck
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
  // Admins may move to any stage; everyone else follows the configured workflow.
  if (!transition && role !== 'admin') return { ok: false, reason: 'This transition is not allowed by the project workflow.' }

  if (role !== 'admin' && transition && !transition.allowed_roles.includes(role)) {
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

  return { ok: true, requiresComment: Boolean(transition?.requires_comment) || target.qa_outcome === 'failed' }
}

/** Every other stage of the project, in order, with whether this user may move the issue there. */
export function getStageOptions(ctx: TransitionContext): StageOption[] {
  return sortStages(ctx.stages)
    .filter((s) => s.id !== ctx.issue.stage_id)
    .map((stage) => ({ stage, check: checkTransition(ctx, stage.id) }))
}

export function getAllowedTransitions(ctx: TransitionContext): AllowedTransition[] {
  return getStageOptions(ctx).flatMap(({ stage, check }) => {
    if (!check.ok) return []
    const transition = ctx.transitions.find((t) => t.from_stage_id === ctx.issue.stage_id && t.to_stage_id === stage.id)
    return [{ transition, stage, requiresComment: check.requiresComment }]
  })
}

/** Compact label for why a stage is unavailable (the full reason is announced to screen readers). */
export function shortReason(reason: string) {
  if (/workflow/i.test(reason)) return 'not in workflow'
  if (/role/i.test(reason)) return 'QA / admin only'
  if (/assigned/i.test(reason)) return 'not assigned to you'
  if (/QA Passed/i.test(reason)) return 'QA only'
  if (/archived/i.test(reason)) return 'archived'
  return 'not allowed'
}

export function sortStages<T extends Pick<WorkflowStage, 'position' | 'name'>>(stages: T[]): T[] {
  return [...stages].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))
}
