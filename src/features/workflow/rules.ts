import type { Issue, OrgRole, WorkflowStage } from '@/types/domain'

/**
 * Client-side mirror of public.transition_issue() validation. Any project member
 * may move a non-archived issue to any stage of its project; the issue history
 * records who moved it. Moving into a QA-failed stage needs a reason. The server
 * re-validates everything.
 */
export interface AllowedTransition {
  stage: WorkflowStage
  requiresComment: boolean
}

export interface StageOption {
  stage: WorkflowStage
  check: TransitionCheck
}

export interface TransitionContext {
  issue: Pick<Issue, 'stage_id' | 'archived_at'>
  stages: WorkflowStage[]
  role: OrgRole | null | undefined
  userId: string | null | undefined
}

export type TransitionCheck = { ok: true; requiresComment: boolean } | { ok: false; reason: string }

export function checkTransition(ctx: TransitionContext, toStageId: string): TransitionCheck {
  const { issue, stages, role, userId } = ctx
  if (!role || !userId) return { ok: false, reason: 'You do not have access to this project.' }
  if (issue.archived_at) return { ok: false, reason: 'Archived issues cannot change stage.' }
  if (toStageId === issue.stage_id) return { ok: false, reason: 'The issue is already in this stage.' }

  const target = stages.find((s) => s.id === toStageId)
  if (!target) return { ok: false, reason: 'Target stage does not belong to this project.' }

  return { ok: true, requiresComment: target.qa_outcome === 'failed' }
}

/** Every other stage of the project, in order, with whether this user may move the issue there. */
export function getStageOptions(ctx: TransitionContext): StageOption[] {
  return sortStages(ctx.stages)
    .filter((s) => s.id !== ctx.issue.stage_id)
    .map((stage) => ({ stage, check: checkTransition(ctx, stage.id) }))
}

export function getAllowedTransitions(ctx: TransitionContext): AllowedTransition[] {
  return getStageOptions(ctx).flatMap(({ stage, check }) => (check.ok ? [{ stage, requiresComment: check.requiresComment }] : []))
}

/** Compact label for why a stage is unavailable (the full reason is announced to screen readers). */
export function shortReason(reason: string) {
  if (/archived/i.test(reason)) return 'archived'
  return 'not allowed'
}

export function sortStages<T extends Pick<WorkflowStage, 'position' | 'name'>>(stages: T[]): T[] {
  return [...stages].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))
}
