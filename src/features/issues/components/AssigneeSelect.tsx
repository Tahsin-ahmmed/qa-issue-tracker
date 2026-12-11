import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { UserLabel } from '@/components/common/UserAvatar'
import { ROLE_LABELS } from '@/lib/permissions'
import { cn } from '@/lib/utils'
import type { Member, Project, ProjectMember } from '@/types/domain'

const NONE = '__none__'

/** Members who may be assigned in a project (mirrors public.user_project_role). */
export function assignableMembers(members: Member[], project: Pick<Project, 'members_only'> | null | undefined, projectMembers: ProjectMember[] = []) {
  if (!project?.members_only) return members
  const ids = new Set(projectMembers.map((m) => m.user_id))
  return members.filter((m) => m.role === 'admin' || ids.has(m.user_id))
}

export function AssigneeSelect({ members, value, onChange, disabled, id, className }: {
  members: Member[]
  value: string | null
  onChange: (value: string | null) => void
  disabled?: boolean
  id?: string
  className?: string
}) {
  const developersFirst = [...members].sort((a, b) => Number(b.role === 'developer') - Number(a.role === 'developer'))
  return (
    <Select value={value ?? NONE} onValueChange={(v) => onChange(v === NONE ? null : v)} disabled={disabled}>
      <SelectTrigger id={id} className={cn('w-full', className)} aria-label="Assignee">
        <SelectValue placeholder="Unassigned" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}><span className="text-muted-foreground">Unassigned</span></SelectItem>
        {developersFirst.map((m) => (
          <SelectItem key={m.user_id} value={m.user_id}>
            <UserLabel profile={m.profile} />
            <span className="ml-1 text-xs text-muted-foreground">{ROLE_LABELS[m.role]}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
