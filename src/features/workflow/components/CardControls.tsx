import { Check, CircleUser } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useUpdateIssue } from '@/features/issues/api'
import { PriorityBadge, SeverityIndicator } from '@/features/issues/components/Badges'
import { PRIORITIES, PRIORITY_META, SEVERITIES, SEVERITY_META } from '@/features/issues/constants'
import { displayName } from '@/features/issues/format'
import { toUserMessage } from '@/lib/errors'
import { ROLE_LABELS } from '@/lib/permissions'
import { cn } from '@/lib/utils'
import type { IssueListItem, Member, Priority, Severity } from '@/types/domain'
import type { TransitionContext } from '../rules'
import { TransitionMenu } from './TransitionMenu'

/**
 * Keeps clicks and pointer presses inside a card control from starting a drag
 * or opening the issue. React events from portalled menus bubble through here too.
 */
export function CardControl({ children, className }: { children: ReactNode; className?: string }) {
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation()
  return (
    <span className={cn('inline-flex', className)} onPointerDown={stop} onClick={stop} onKeyDown={stop}>
      {children}
    </span>
  )
}

const chip = 'inline-flex h-6 items-center gap-1 rounded-full border bg-background px-2 text-[11px] font-medium outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent'

export function StatusControl({ issue, ctx }: { issue: IssueListItem; ctx: Omit<TransitionContext, 'issue'> }) {
  return (
    <CardControl>
      <TransitionMenu issue={issue} ctx={ctx} trigger={
        <button type="button" className={chip} aria-label={`Status: ${issue.stage_name}. Change status`} title="Change status">
          <span className="size-2 rounded-full" style={{ backgroundColor: issue.stage_color }} aria-hidden />
          <span className="max-w-[96px] truncate">{issue.stage_name}</span>
        </button>
      } />
    </CardControl>
  )
}

function usePatch(issue: IssueListItem) {
  const update = useUpdateIssue()
  return async (patch: Parameters<typeof update.mutateAsync>[0]['patch'], message: string) => {
    try {
      await update.mutateAsync({ issueId: issue.id, patch })
      toast.success(`${issue.issue_key}: ${message}`)
    } catch (error) {
      toast.error(toUserMessage(error))
    }
  }
}

export function PriorityControl({ issue, editable }: { issue: IssueListItem; editable: boolean }) {
  const patch = usePatch(issue)
  if (!editable) return <PriorityBadge priority={issue.priority} />
  return (
    <CardControl>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Priority: ${PRIORITY_META[issue.priority].label}. Change priority`} title="Change priority">
            <PriorityBadge priority={issue.priority} className="cursor-pointer hover:brightness-95" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuLabel>Priority</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={issue.priority}
            onValueChange={(v) => v !== issue.priority && void patch({ priority: v as Priority }, `priority set to ${PRIORITY_META[v as Priority].label}`)}>
            {PRIORITIES.map((p) => <DropdownMenuRadioItem key={p} value={p}><PriorityBadge priority={p} /></DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </CardControl>
  )
}

export function SeverityControl({ issue, editable }: { issue: IssueListItem; editable: boolean }) {
  const patch = usePatch(issue)
  if (!editable) return <SeverityIndicator severity={issue.severity} showLabel={false} />
  return (
    <CardControl>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className="rounded-md p-1 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent"
            aria-label={`Severity: ${SEVERITY_META[issue.severity].label}. Change severity`} title={`Severity: ${SEVERITY_META[issue.severity].label}`}>
            <SeverityIndicator severity={issue.severity} showLabel={false} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Severity</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={issue.severity}
            onValueChange={(v) => v !== issue.severity && void patch({ severity: v as Severity }, `severity set to ${SEVERITY_META[v as Severity].label}`)}>
            {SEVERITIES.map((sv) => <DropdownMenuRadioItem key={sv} value={sv}><SeverityIndicator severity={sv} /></DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </CardControl>
  )
}

export function AssigneeControl({ issue, members, editable }: { issue: IssueListItem; members: Member[]; editable: boolean }) {
  const patch = usePatch(issue)
  const [open, setOpen] = useState(false)
  const current = members.find((m) => m.user_id === issue.assignee_id)
  const avatar = (
    <span title={current ? displayName(current.profile) : 'Unassigned'}>
      {current ? <UserAvatar profile={current.profile} size="sm" /> : <CircleUser className="size-6 text-muted-foreground/70" aria-hidden />}
    </span>
  )
  if (!editable) return avatar
  const sorted = [...members].sort((a, b) => Number(b.role === 'developer') - Number(a.role === 'developer'))
  const choose = (userId: string | null) => {
    setOpen(false)
    if (userId === issue.assignee_id) return
    const name = userId ? displayName(members.find((m) => m.user_id === userId)?.profile) : null
    void patch({ assignee_id: userId }, name ? `assigned to ${name}` : 'unassigned')
  }
  return (
    <CardControl>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Assignee: ${current ? displayName(current.profile) : 'Unassigned'}. Change assignee`}>
            {avatar}
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-64 p-0">
          <Command>
            <CommandInput placeholder="Assign to…" />
            <CommandList>
              <CommandEmpty>No members found.</CommandEmpty>
              <CommandGroup>
                <CommandItem value="__none" onSelect={() => choose(null)}>
                  <CircleUser className="size-4" aria-hidden /> No assignee
                  {!issue.assignee_id && <Check className="ml-auto size-4" aria-hidden />}
                </CommandItem>
              </CommandGroup>
              <CommandGroup heading="Team members">
                {sorted.map((m) => (
                  <CommandItem key={m.user_id} value={`${displayName(m.profile)} ${m.profile?.email ?? ''} ${m.user_id}`} onSelect={() => choose(m.user_id)}>
                    <UserAvatar profile={m.profile} size="sm" className="size-5" />
                    <span className="truncate">{displayName(m.profile)}</span>
                    <span className="text-xs text-muted-foreground">{ROLE_LABELS[m.role]}</span>
                    {issue.assignee_id === m.user_id && <Check className="ml-auto size-4" aria-hidden />}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </CardControl>
  )
}
