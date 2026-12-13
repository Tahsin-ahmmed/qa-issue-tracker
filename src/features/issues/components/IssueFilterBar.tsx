import { Filter, Search, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { MultiSelect } from '@/components/common/MultiSelect'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label as UiLabel } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { displayName } from '../format'
import type { Label, Member, Project, StageCategory, WorkflowStage } from '@/types/domain'
import { PRIORITIES, PRIORITY_META, SEVERITIES, SEVERITY_META } from '../constants'
import { countActiveFilters, DEFAULT_FILTERS, type IssueFilters } from '../filters'

const CATEGORY_LABELS: Record<StageCategory, string> = { open: 'Open', in_progress: 'In progress', done: 'Done' }

export function IssueFilterBar({ filters, onChange, projects, stages, labels, members, singleProject, lockedPerson }: {
  filters: IssueFilters
  onChange: (patch: Partial<IssueFilters>) => void
  projects: Project[]
  stages: WorkflowStage[]
  labels: Array<Label & { projectKey?: string }>
  members: Member[]
  singleProject: boolean
  /** Hide a person filter that the page already fixes (e.g. My issues). */
  lockedPerson?: 'assignee' | 'reporter'
}) {
  const [search, setSearch] = useState(filters.search)
  // Re-sync the input when the URL changes externally (e.g. back/forward, clear filters).
  const [syncedSearch, setSyncedSearch] = useState(filters.search)
  if (syncedSearch !== filters.search) {
    setSyncedSearch(filters.search)
    setSearch(filters.search)
  }
  useEffect(() => {
    if (search === filters.search) return
    const t = setTimeout(() => onChange({ search, page: 1 }), 300)
    return () => clearTimeout(t)
  }, [search, filters.search, onChange])

  const set = (patch: Partial<IssueFilters>) => onChange({ ...patch, page: 1 })
  const memberOptions = members.map((m) => ({ value: m.user_id, label: displayName(m.profile) }))
  const advancedCount = [filters.reporters.length, filters.environment, filters.createdFrom, filters.createdTo,
    filters.updatedFrom, filters.updatedTo, filters.archived].filter(Boolean).length
  const active = countActiveFilters(filters)

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-64">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title or key…" className="pl-8" aria-label="Search issues" />
      </div>
      <Select value={filters.project} onValueChange={(v) => set({ project: v, stages: [], labels: [] })}>
        <SelectTrigger className="h-9 w-[180px]" aria-label="Project filter"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="current">Current project</SelectItem>
          <SelectItem value="all">All projects</SelectItem>
          {projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.key} · {p.name}</SelectItem>)}
        </SelectContent>
      </Select>
      {singleProject ? (
        <MultiSelect className="w-[150px]" placeholder="Stage" value={filters.stages} onChange={(stages) => set({ stages })}
          options={stages.map((s) => ({ value: s.id, label: s.name, icon: <span className="size-2 rounded-full" style={{ backgroundColor: s.color }} /> }))} />
      ) : (
        <MultiSelect className="w-[150px]" placeholder="Status" value={filters.categories} onChange={(v) => set({ categories: v as StageCategory[] })}
          options={(Object.keys(CATEGORY_LABELS) as StageCategory[]).map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))} />
      )}
      <MultiSelect className="w-[140px]" placeholder="Priority" value={filters.priorities} onChange={(v) => set({ priorities: v as IssueFilters['priorities'] })}
        options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_META[p].label }))} />
      <MultiSelect className="w-[140px]" placeholder="Severity" value={filters.severities} onChange={(v) => set({ severities: v as IssueFilters['severities'] })}
        options={SEVERITIES.map((s) => ({ value: s, label: SEVERITY_META[s].label }))} />
      {lockedPerson !== 'assignee' && (
        <MultiSelect className="w-[150px]" placeholder="Assignee" value={filters.assignees} onChange={(assignees) => set({ assignees })}
          options={[{ value: 'unassigned', label: 'Unassigned' }, ...memberOptions]} />
      )}
      <MultiSelect className="w-[140px]" placeholder="Label" value={filters.labels} onChange={(v) => set({ labels: v })}
        options={labels.map((l) => ({ value: l.id, label: l.projectKey ? `${l.name} · ${l.projectKey}` : l.name }))} />

      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" size="default" className="h-9">
            <Filter /> More{advancedCount > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">{advancedCount}</span>}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="grid w-80 gap-3" align="start">
          {lockedPerson !== 'reporter' && (
            <div className="grid gap-1.5">
              <UiLabel>Reporter</UiLabel>
              <MultiSelect placeholder="Any reporter" value={filters.reporters} onChange={(reporters) => set({ reporters })} options={memberOptions} />
            </div>
          )}
          <div className="grid gap-1.5">
            <UiLabel htmlFor="f-env">Environment contains</UiLabel>
            <Input id="f-env" value={filters.environment} onChange={(e) => set({ environment: e.target.value })} placeholder="e.g. Chrome" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="grid gap-1.5"><UiLabel htmlFor="f-cf">Created from</UiLabel>
              <Input id="f-cf" type="date" value={filters.createdFrom} onChange={(e) => set({ createdFrom: e.target.value })} /></div>
            <div className="grid gap-1.5"><UiLabel htmlFor="f-ct">Created to</UiLabel>
              <Input id="f-ct" type="date" value={filters.createdTo} onChange={(e) => set({ createdTo: e.target.value })} /></div>
            <div className="grid gap-1.5"><UiLabel htmlFor="f-uf">Updated from</UiLabel>
              <Input id="f-uf" type="date" value={filters.updatedFrom} onChange={(e) => set({ updatedFrom: e.target.value })} /></div>
            <div className="grid gap-1.5"><UiLabel htmlFor="f-ut">Updated to</UiLabel>
              <Input id="f-ut" type="date" value={filters.updatedTo} onChange={(e) => set({ updatedTo: e.target.value })} /></div>
          </div>
          <div className="flex items-center justify-between">
            <UiLabel htmlFor="f-arch">Show archived issues only</UiLabel>
            <Switch id="f-arch" checked={filters.archived} onCheckedChange={(archived) => set({ archived })} />
          </div>
        </PopoverContent>
      </Popover>

      {(active > 0 || filters.search) && (
        <Button variant="ghost" className="h-9" onClick={() => {
          setSearch('')
          onChange({ ...DEFAULT_FILTERS, project: filters.project, sort: filters.sort, dir: filters.dir, pageSize: filters.pageSize })
        }}>
          <X /> Clear
        </Button>
      )}
    </div>
  )
}
