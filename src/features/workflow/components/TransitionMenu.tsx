import { Check, ChevronDown, Lock } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useTransitionIssue } from '@/features/issues/api'
import { StageBadge } from '@/features/issues/components/Badges'
import { toUserMessage } from '@/lib/errors'
import type { IssueListItem, WorkflowStage } from '@/types/domain'
import { getStageOptions, shortReason, type TransitionContext } from '../rules'
import { TransitionCommentDialog } from './TransitionCommentDialog'

/** Shows the current stage and every other stage; ones this user may not move to are disabled with the reason. */
export function TransitionMenu({ issue, ctx, trigger }: {
  issue: IssueListItem
  ctx: Omit<TransitionContext, 'issue'>
  /** Custom trigger element (e.g. a compact chip on a board card). */
  trigger?: ReactNode
}) {
  const mutation = useTransitionIssue()
  const [pending, setPending] = useState<WorkflowStage | null>(null)
  const options = getStageOptions({ ...ctx, issue })
  const current = ctx.stages.find((s) => s.id === issue.stage_id)

  const run = async (stage: WorkflowStage, comment?: string) => {
    try {
      await mutation.mutateAsync({ issueId: issue.id, toStageId: stage.id, comment })
      toast.success(`${issue.issue_key} moved to ${stage.name}`)
      setPending(null)
    } catch (error) {
      toast.error(toUserMessage(error))
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          {trigger ?? <Button variant="outline" className="w-full justify-between" disabled={mutation.isPending} aria-label={`Stage: ${issue.stage_name}. Change stage`}>
            <StageBadge name={issue.stage_name} color={issue.stage_color} className="border-0 px-0" />
            <ChevronDown className="opacity-60" aria-hidden />
          </Button>}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuLabel>Move to…</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {current && (
            <DropdownMenuItem disabled className="opacity-100">
              <StageBadge name={current.name} color={current.color} className="border-0 px-0" />
              <Check className="ml-auto" aria-label="Current stage" />
            </DropdownMenuItem>
          )}
          {options.map(({ stage, check }) => (
            <DropdownMenuItem key={stage.id} disabled={!check.ok} title={check.ok ? undefined : check.reason}
              onSelect={() => check.ok && (check.requiresComment ? setPending(stage) : void run(stage))}>
              <StageBadge name={stage.name} color={stage.color} className="border-0 px-0" />
              {check.ok
                ? check.requiresComment && <span className="ml-auto text-[10px] text-muted-foreground">reason</span>
                : <span className="ml-auto inline-flex items-center gap-1 text-[10px] text-muted-foreground"><Lock className="size-3" aria-hidden />{shortReason(check.reason)}<span className="sr-only">: {check.reason}</span></span>}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <TransitionCommentDialog stage={pending} issueKey={issue.issue_key} onCancel={() => setPending(null)}
        onConfirm={(comment) => run(pending!, comment)} />
    </>
  )
}
