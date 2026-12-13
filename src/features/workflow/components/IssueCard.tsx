import { useDraggable } from '@dnd-kit/core'
import { format } from 'date-fns'
import { memo, type ReactNode } from 'react'
import { Link } from 'react-router'
import { UserAvatar } from '@/components/common/UserAvatar'
import { LabelList, PriorityBadge, SeverityIndicator } from '@/features/issues/components/Badges'
import { displayName, shortAge } from '@/features/issues/format'
import { cn } from '@/lib/utils'
import type { IssueListItem, Label, Profile } from '@/types/domain'

export interface IssueCardProps {
  issue: IssueListItem
  labels: Map<string, Label>
  assignee: Profile | null | undefined
  draggable?: boolean
  overlay?: boolean
  onOpen?: (issue: IssueListItem) => void
  /** Interactive replacements for the read-only status/priority/assignee display. */
  controls?: { status?: ReactNode; priority?: ReactNode; severity?: ReactNode; assignee?: ReactNode }
}

export const IssueCardView = memo(function IssueCardView({ issue, labels, assignee, overlay, controls, className }: IssueCardProps & { className?: string }) {
  return (
    <div className={cn('rounded-lg border bg-card p-3 text-left shadow-xs', overlay && 'rotate-1 shadow-lg ring-2 ring-primary/40', className)}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <Link to={`/issues/${issue.issue_key}`} className="font-mono text-[11px] text-muted-foreground hover:text-primary hover:underline"
          onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
          {issue.issue_key}
        </Link>
        {controls?.severity ?? <SeverityIndicator severity={issue.severity} showLabel={false} />}
      </div>
      <p className="mb-2 line-clamp-3 text-sm leading-snug font-medium">{issue.title}</p>
      <div className="mb-2"><LabelList ids={issue.label_ids} labels={labels} max={3} /></div>
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          {controls?.status}
          {controls?.priority ?? <PriorityBadge priority={issue.priority} />}
        </span>
        <span className="flex shrink-0 items-center gap-1.5 text-[11px] whitespace-nowrap text-muted-foreground">
          <span className="tabular-nums" title={`Updated ${format(new Date(issue.updated_at), 'PP p')}`}>{shortAge(issue.updated_at)}</span>
          {controls?.assignee ?? (
            <span title={assignee ? displayName(assignee) : 'Unassigned'}>
              <UserAvatar profile={assignee ?? null} size="sm" />
            </span>
          )}
        </span>
      </div>
    </div>
  )
})

export function DraggableIssueCard(props: IssueCardProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: props.issue.id,
    disabled: !props.draggable,
    data: { issue: props.issue },
  })
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onClick={() => props.onOpen?.(props.issue)}
      aria-roledescription="Draggable issue"
      aria-label={`${props.issue.issue_key}: ${props.issue.title}`}
      className={cn('rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring', props.draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer', isDragging && 'opacity-30')}
    >
      <IssueCardView {...props} className="transition-colors hover:border-primary/40" />
    </div>
  )
}
