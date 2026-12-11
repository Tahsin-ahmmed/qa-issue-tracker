import { FolderKanban } from 'lucide-react'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { cn } from '@/lib/utils'

export function ProjectSelector({ className }: { className?: string }) {
  const { projects, project, setProject } = useWorkspace()
  if (projects.length === 0) return null
  const active = projects.filter((p) => p.status === 'active')
  const archived = projects.filter((p) => p.status === 'archived')

  return (
    <Select value={project?.id} onValueChange={setProject}>
      <SelectTrigger className={cn('h-9 w-[220px] bg-card', className)} aria-label="Current project">
        <FolderKanban className="size-4 text-muted-foreground" aria-hidden />
        <SelectValue placeholder="Select project" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectLabel>Projects</SelectLabel>
          {active.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              <span className="font-mono text-xs text-muted-foreground">{p.key}</span> {p.name}
            </SelectItem>
          ))}
        </SelectGroup>
        {archived.length > 0 && (
          <SelectGroup>
            <SelectLabel>Archived</SelectLabel>
            {archived.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                <span className="font-mono text-xs text-muted-foreground">{p.key}</span> {p.name}
              </SelectItem>
            ))}
          </SelectGroup>
        )}
      </SelectContent>
    </Select>
  )
}
