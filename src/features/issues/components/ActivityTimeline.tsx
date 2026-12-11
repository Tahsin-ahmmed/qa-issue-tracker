import { format, formatDistanceToNow } from 'date-fns'
import { CheckCircle2, CircleDot, GitCommitHorizontal, MessageSquare, RotateCcw, XCircle } from 'lucide-react'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import type { HistoryEntry, Member } from '@/types/domain'
import { displayName } from '../format'
import { useIssueHistory } from '../history-api'
import { describeHistory } from '../history-format'

const ICONS: Partial<Record<HistoryEntry['action'], { icon: typeof CircleDot; className: string }>> = {
  created: { icon: CircleDot, className: 'text-primary' },
  qa_passed: { icon: CheckCircle2, className: 'text-emerald-600' },
  qa_failed: { icon: XCircle, className: 'text-red-600' },
  reopened: { icon: RotateCcw, className: 'text-amber-600' },
  comment_added: { icon: MessageSquare, className: 'text-muted-foreground' },
}

export function ActivityTimeline({ issueId, members }: { issueId: string; members: Map<string, Member> }) {
  const { data = [], isLoading } = useIssueHistory(issueId)
  const name = (id: string | null) => (id ? displayName(members.get(id)?.profile ?? null) : 'Unknown')

  if (isLoading) return <div className="space-y-3"><Skeleton className="h-8" /><Skeleton className="h-8" /><Skeleton className="h-8" /></div>
  if (data.length === 0) return <p className="text-sm text-muted-foreground">No activity recorded.</p>

  return (
    <ol className="relative grid gap-4 border-l pl-6" aria-label="Activity history">
      {data.map((entry) => {
        const actor = entry.actor_id ? members.get(entry.actor_id)?.profile : null
        const meta = ICONS[entry.action] ?? { icon: GitCommitHorizontal, className: 'text-muted-foreground' }
        const reason = typeof entry.metadata?.reason === 'string' ? entry.metadata.reason : null
        return (
          <li key={entry.id} className="relative">
            <span className="absolute top-0.5 -left-[33px] flex size-4 items-center justify-center rounded-full bg-background">
              <meta.icon className={cn('size-4', meta.className)} aria-hidden />
            </span>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <UserAvatar profile={actor} size="sm" />
              <span className="font-medium">{actor ? displayName(actor) : entry.actor_id ? 'Former member' : 'System'}</span>
              <span className="text-muted-foreground">{describeHistory(entry, name)}</span>
              <time className="text-xs text-muted-foreground" dateTime={entry.created_at} title={format(new Date(entry.created_at), 'PPpp')}>
                {formatDistanceToNow(new Date(entry.created_at), { addSuffix: true })}
              </time>
            </div>
            {reason && <p className="mt-1 rounded-md bg-muted px-3 py-1.5 text-sm whitespace-pre-wrap">{reason}</p>}
          </li>
        )
      })}
    </ol>
  )
}
