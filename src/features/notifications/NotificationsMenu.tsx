import { formatDistanceToNow } from 'date-fns'
import { Bell } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useUserId } from '@/features/auth/AuthProvider'
import { displayName } from '@/features/issues/format'
import { useMemberMap } from '@/features/organizations/api'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { cn } from '@/lib/utils'
import { useMarkNotificationsRead, useNotifications } from './api'

export function NotificationsMenu() {
  const userId = useUserId()
  const { organization, setOrganization } = useWorkspace()
  const { map } = useMemberMap(organization.id)
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const { data = [], isLoading } = useNotifications(userId)
  const markRead = useMarkNotificationsRead(userId)
  const unread = data.filter((n) => !n.read_at).length

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`Notifications${unread ? ` (${unread} unread)` : ''}`}>
          <Bell />
          {unread > 0 && (
            <span className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <span className="text-sm font-semibold">Notifications</span>
          {unread > 0 && (
            <Button variant="link" size="sm" className="h-auto p-0" onClick={() => markRead.mutate('all')}>Mark all read</Button>
          )}
        </div>
        <ScrollArea className="max-h-96">
          {isLoading ? (
            <p className="p-4 text-sm text-muted-foreground">Loading…</p>
          ) : data.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">You're all caught up.</p>
          ) : (
            <ul>
              {data.map((n) => {
                const actor = n.actor_id ? map.get(n.actor_id)?.profile : null
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      className={cn('flex w-full gap-3 px-4 py-3 text-left text-sm hover:bg-muted/60', !n.read_at && 'bg-accent/40')}
                      onClick={() => {
                        if (!n.read_at) markRead.mutate([n.id])
                        setOpen(false)
                        if (n.issue_key) {
                          if (n.organization_id !== organization.id) setOrganization(n.organization_id)
                          navigate(`/issues/${n.issue_key}`)
                        }
                      }}
                    >
                      <UserAvatar profile={actor} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block">
                          <strong className="font-medium">{actor ? displayName(actor) : 'Someone'}</strong> {n.summary}
                        </span>
                        {n.issue_key && (
                          <span className="block truncate text-xs text-muted-foreground">{n.issue_key} · {n.issue_title}</span>
                        )}
                        <span className="text-xs text-muted-foreground">{formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}</span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  )
}
