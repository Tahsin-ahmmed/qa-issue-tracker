import { useDraggable } from '@dnd-kit/core'
import { format, isBefore, startOfToday } from 'date-fns'
import { CalendarClock, CalendarPlus, Clock3 } from 'lucide-react'
import { memo, type ReactNode } from 'react'
import { Link } from 'react-router'
import { UserAvatar } from '@/components/common/UserAvatar'
import { LabelList, PriorityBadge, SeverityIndicator } from '@/features/issues/components/Badges'
import { displayName, shortAge } from '@/features/issues/format'
import { DISPLAY_PROPS, type DisplayProp } from '@/features/issues/view-options'
import { cn } from '@/lib/utils'
import type { IssueListItem, Label, Profile } from '@/types/domain'

const ALL_PROPS: ReadonlySet<DisplayProp> = new Set(DISPLAY_PROPS)

export interface IssueCardProps {
  issue: IssueListItem
  labels: Map<string, Label>
  assignee: Profile | null | undefined
  draggable?: boolean
  overlay?: boolean
  onOpen?: (issue: IssueListItem) => void
  /** Interactive replacements for the read-only status/priority/severity/assignee display. */
  controls?: { status?: ReactNode; priority?: ReactNode; severity?: ReactNode; assignee?: ReactNode }
  /** Which properties to show (defaults to all). The title is always shown. */
  display?: ReadonlySet<DisplayProp>
}

export const IssueCardView = memo(function IssueCardView({ issue, labels, assignee, overlay, controls, display = ALL_PROPS, className }: IssueCardProps & { className?: string }) {
  const show = (p: DisplayProp) => display.has(p)
  const overdue = issue.due_date && isBefore(new Date(`${issue.due_date}T00:00:00`), startOfToday()) && issue.stage_category !== 'done'
  const hasTopRow = show('id') || show('severity')
  const hasMeta = show('status') || show('priority') || show('due') || show('created') || show('updated') || show('assignee')
  return (
    <div className={cn('rounded-lg border bg-card p-3 text-left shadow-xs', overlay && 'rotate-1 shadow-lg ring-2 ring-primary/40', className)}>
      {hasTopRow && (
        <div className="mb-1.5 flex min-h-5 items-center justify-between gap-2">
          {show('id') ? (
            <Link to={`/issues/${issue.issue_key}`} className="font-mono text-[11px] text-muted-foreground hover:text-primary hover:underline"
              onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
              {issue.issue_key}
            </Link>
          ) : <span />}
          {show('severity') && (controls?.severity ?? <SeverityIndicator severity={issue.severity} showLabel={false} />)}
        </div>
      )}
      <p className="line-clamp-3 text-sm leading-snug font-medium">{issue.title}</p>
      {show('labels') && issue.label_ids.length > 0 && <div className="mt-2"><LabelList ids={issue.label_ids} labels={labels} max={3} /></div>}
      {hasMeta && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {show('status') && controls?.status}
          {show('priority') && (controls?.priority ?? <PriorityBadge priority={issue.priority} />)}
          {show('due') && issue.due_date && (
            <span className={cn('inline-flex items-center gap-1 text-[11px] whitespace-nowrap', overdue ? 'font-medium text-destructive' : 'text-muted-foreground')}
              title={`Due ${format(new Date(`${issue.due_date}T00:00:00`), 'PP')}${overdue ? ' (overdue)' : ''}`}>
              <CalendarClock className="size-3" aria-hidden />{format(new Date(`${issue.due_date}T00:00:00`), 'MMM d')}
            </span>
          )}
          <span className="ml-auto flex shrink-0 items-center gap-2 text-[11px] whitespace-nowrap text-muted-foreground">
            {show('created') && (
              <span className="inline-flex items-center gap-0.5 tabular-nums" title={`Created ${format(new Date(issue.created_at), 'PP p')}`}>
                <CalendarPlus className="size-3" aria-hidden />{shortAge(issue.created_at)}
              </span>
            )}
            {show('updated') && (
              <span className="inline-flex items-center gap-0.5 tabular-nums" title={`Updated ${format(new Date(issue.updated_at), 'PP p')}`}>
                <Clock3 className="size-3" aria-hidden />{shortAge(issue.updated_at)}
              </span>
            )}
            {show('assignee') && (controls?.assignee ?? (
              <span title={assignee ? displayName(assignee) : 'Unassigned'}>
                <UserAvatar profile={assignee ?? null} size="sm" />
              </span>
            ))}
          </span>
        </div>
      )}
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
