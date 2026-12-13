import { ArrowRight, ChevronDown } from 'lucide-react'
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
import { getAllowedTransitions, type TransitionContext } from '../rules'
import { TransitionCommentDialog } from './TransitionCommentDialog'

/** Shows the current stage and only the transitions the user may perform. */
export function TransitionMenu({ issue, ctx, trigger }: {
  issue: IssueListItem
  ctx: Omit<TransitionContext, 'issue'>
  /** Custom trigger element (e.g. a compact chip on a board card). */
  trigger?: ReactNode
}) {
  const mutation = useTransitionIssue()
  const [pending, setPending] = useState<WorkflowStage | null>(null)
  const allowed = getAllowedTransitions({ ...ctx, issue })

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
          {allowed.length === 0 ? (
            <p className="px-2 py-2 text-sm text-muted-foreground">No transitions available to you from this stage.</p>
          ) : (
            allowed.map(({ stage, requiresComment }) => (
              <DropdownMenuItem key={stage.id} onSelect={() => (requiresComment ? setPending(stage) : void run(stage))}>
                <ArrowRight aria-hidden />
                <StageBadge name={stage.name} color={stage.color} className="border-0 px-0" />
                {requiresComment && <span className="ml-auto text-[10px] text-muted-foreground">comment</span>}
              </DropdownMenuItem>
            ))
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <TransitionCommentDialog stage={pending} issueKey={issue.issue_key} onCancel={() => setPending(null)}
        onConfirm={(comment) => run(pending!, comment)} />
    </>
  )
}
