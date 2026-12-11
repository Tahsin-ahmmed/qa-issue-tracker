import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, useDroppable, useSensor, useSensors,
  type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { FolderPlus, KanbanSquare, Plus, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { FormField } from '@/components/common/FormField'
import { InlineSpinner } from '@/components/common/FullPageSpinner'
import { MultiSelect } from '@/components/common/MultiSelect'
import { EmptyState, ErrorState } from '@/components/common/States'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useUserId } from '@/features/auth/AuthProvider'
import { BOARD_LIMIT, transitionIssue, useBoardIssues, useCreateIssue } from '@/features/issues/api'
import { PriorityBadge } from '@/features/issues/components/Badges'
import { comparePriority, PRIORITIES, PRIORITY_META } from '@/features/issues/constants'
import { displayName, formatIssueKey } from '@/features/issues/format'
import { emptyIssueForm, issueFormSchema, quickIssueSchema } from '@/features/issues/schemas'
import { useMemberMap } from '@/features/organizations/api'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { useLabels } from '@/features/projects/labels-api'
import { toUserMessage } from '@/lib/errors'
import { canCreateIssue } from '@/lib/permissions'
import { qk } from '@/lib/query-keys'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import type { IssueListItem, Label, Member, Priority, WorkflowStage } from '@/types/domain'
import { useStages, useTransitions } from './api'
import { DraggableIssueCard, IssueCardView } from './components/IssueCard'
import { TransitionCommentDialog } from './components/TransitionCommentDialog'
import { checkTransition, getAllowedTransitions, type TransitionContext } from './rules'

function Column({ stage, issues, labels, members, canDrag, dropState, onQuickCreate }: {
  stage: WorkflowStage
  issues: IssueListItem[]
  labels: Map<string, Label>
  members: Map<string, Member>
  canDrag: (issue: IssueListItem) => boolean
  dropState: 'idle' | 'allowed' | 'blocked'
  onQuickCreate?: () => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id, data: { stage } })
  return (
    <section
      aria-label={`${stage.name} column, ${issues.length} issues`}
      className={cn(
        'flex w-72 shrink-0 flex-col rounded-lg border bg-muted/50 transition-colors',
        dropState === 'allowed' && 'border-primary/40 bg-accent/60',
        dropState === 'allowed' && isOver && 'border-primary bg-accent',
        dropState === 'blocked' && 'opacity-50',
      )}
    >
      <header className="flex items-center gap-2 px-3 py-2.5">
        <span className="size-2.5 rounded-full" style={{ backgroundColor: stage.color }} aria-hidden />
        <h2 className="truncate text-sm font-semibold">{stage.name}</h2>
        <span className="rounded-full bg-background px-1.5 text-xs text-muted-foreground tabular-nums">{issues.length}</span>
        {onQuickCreate && (
          <Button variant="ghost" size="icon-xs" className="ml-auto" onClick={onQuickCreate} aria-label={`Quick create issue in ${stage.name}`}>
            <Plus />
          </Button>
        )}
      </header>
      <div ref={setNodeRef} className="flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
        {issues.length === 0 ? (
          <p className="rounded-md border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">No issues</p>
        ) : (
          issues.map((issue) => (
            <DraggableIssueCard key={issue.id} issue={issue} labels={labels}
              assignee={issue.assignee_id ? members.get(issue.assignee_id)?.profile : null} draggable={canDrag(issue)} />
          ))
        )}
      </div>
    </section>
  )
}

type QuickValues = { title: string; description: string; priority: Priority }

function QuickCreateDialog({ open, onOpenChange, projectId, projectKey }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  projectId: string
  projectKey: string
}) {
  const create = useCreateIssue()
  const { register, control, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<QuickValues>({
    resolver: zodResolver(quickIssueSchema),
    defaultValues: { title: '', description: '', priority: 'medium' },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form noValidate className="grid gap-4" onSubmit={handleSubmit(async (v) => {
          try {
            const issue = await create.mutateAsync({ projectId, values: issueFormSchema.parse({ ...emptyIssueForm, ...v }) })
            toast.success(`${formatIssueKey(projectKey, issue.number)} created`)
            reset()
            onOpenChange(false)
          } catch (error) {
            toast.error(toUserMessage(error))
          }
        })}>
          <DialogHeader>
            <DialogTitle>Quick create issue</DialogTitle>
            <DialogDescription>Add details, evidence and assignee from the issue page afterwards.</DialogDescription>
          </DialogHeader>
          <FormField id="q-title" label="Title" error={errors.title?.message} required>
            <Input id="q-title" autoFocus aria-invalid={!!errors.title} {...register('title')} />
          </FormField>
          <FormField id="q-desc" label="Description" error={errors.description?.message} required>
            <Textarea id="q-desc" rows={3} aria-invalid={!!errors.description} {...register('description')} />
          </FormField>
          <FormField id="q-priority" label="Priority">
            <Controller control={control} name="priority" render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="q-priority" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{PRIORITIES.map((p) => <SelectItem key={p} value={p}><PriorityBadge priority={p} /></SelectItem>)}</SelectContent>
              </Select>
            )} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting && <InlineSpinner />} Create</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function BoardPage() {
  const userId = useUserId()
  const queryClient = useQueryClient()
  const { organization, role, project } = useWorkspace()
  const projectId = project?.id
  const stagesQuery = useStages(projectId)
  const transitionsQuery = useTransitions(projectId)
  const issuesQuery = useBoardIssues(projectId)
  const { data: labels = [] } = useLabels(projectId)
  const { data: members = [], map: memberMap } = useMemberMap(organization.id)

  const [search, setSearch] = useState('')
  const [assignee, setAssignee] = useState<string>('all')
  const [priorities, setPriorities] = useState<string[]>([])
  const [labelFilter, setLabelFilter] = useState<string[]>([])
  const [activeIssue, setActiveIssue] = useState<IssueListItem | null>(null)
  const [pendingDrop, setPendingDrop] = useState<{ issue: IssueListItem; stage: WorkflowStage } | null>(null)
  const [quickOpen, setQuickOpen] = useState(false)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  )

  // Live board: refresh when issues in this project change elsewhere.
  useEffect(() => {
    if (!projectId) return
    const channel = supabase
      .channel(`board:${projectId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'issues', filter: `project_id=eq.${projectId}` },
        () => queryClient.invalidateQueries({ queryKey: qk.board(projectId) }))
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [projectId, queryClient])

  const stages = useMemo(() => stagesQuery.data ?? [], [stagesQuery.data])
  const transitions = useMemo(() => transitionsQuery.data ?? [], [transitionsQuery.data])
  const labelMap = useMemo(() => new Map(labels.map((l) => [l.id, l])), [labels])
  const ctxBase: Omit<TransitionContext, 'issue'> = { stages, transitions, role, userId, project }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (issuesQuery.data ?? []).filter((i) =>
      (!q || i.title.toLowerCase().includes(q) || i.issue_key.toLowerCase().includes(q)) &&
      (assignee === 'all' || (assignee === 'unassigned' ? !i.assignee_id : i.assignee_id === assignee)) &&
      (priorities.length === 0 || priorities.includes(i.priority)) &&
      (labelFilter.length === 0 || i.label_ids.some((id) => labelFilter.includes(id))))
  }, [issuesQuery.data, search, assignee, priorities, labelFilter])

  const byStage = useMemo(() => {
    const map = new Map<string, IssueListItem[]>(stages.map((s) => [s.id, []]))
    for (const issue of filtered) map.get(issue.stage_id)?.push(issue)
    for (const list of map.values()) {
      list.sort((a, b) => comparePriority(a.priority, b.priority) || b.updated_at.localeCompare(a.updated_at))
    }
    return map
  }, [filtered, stages])

  const allowedTargets = activeIssue ? new Set(getAllowedTransitions({ ...ctxBase, issue: activeIssue }).map((t) => t.stage.id)) : null

  const move = async (issue: IssueListItem, stage: WorkflowStage, comment?: string) => {
    if (!projectId) return
    const key = qk.board(projectId)
    await queryClient.cancelQueries({ queryKey: key })
    const snapshot = queryClient.getQueryData<IssueListItem[]>(key)
    // Optimistic: move the card now, revert if the server rejects the transition.
    queryClient.setQueryData<IssueListItem[]>(key, (old) =>
      old?.map((i) => i.id === issue.id
        ? { ...i, stage_id: stage.id, stage_name: stage.name, stage_color: stage.color, stage_category: stage.category, updated_at: new Date().toISOString() }
        : i))
    try {
      await transitionIssue(issue.id, stage.id, comment)
      toast.success(`${issue.issue_key} moved to ${stage.name}`)
    } catch (error) {
      queryClient.setQueryData(key, snapshot)
      toast.error(toUserMessage(error))
    } finally {
      queryClient.invalidateQueries({ queryKey: qk.issues() })
      queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      queryClient.invalidateQueries({ queryKey: qk.history(issue.id) })
    }
  }

  const onDragStart = (e: DragStartEvent) => setActiveIssue((e.active.data.current?.issue as IssueListItem) ?? null)
  const onDragEnd = (e: DragEndEvent) => {
    const issue = e.active.data.current?.issue as IssueListItem | undefined
    setActiveIssue(null)
    const stage = stages.find((s) => s.id === e.over?.id)
    if (!issue || !stage || stage.id === issue.stage_id) return
    const check = checkTransition({ ...ctxBase, issue }, stage.id)
    if (!check.ok) {
      toast.error(check.reason)
      return
    }
    if (check.requiresComment) setPendingDrop({ issue, stage })
    else void move(issue, stage)
  }

  if (!project) {
    return <EmptyState icon={FolderPlus} title="No projects yet" description="Create a project to start using the board."
      action={<Button asChild><Link to="/projects">Go to projects</Link></Button>} />
  }
  if (stagesQuery.isError || issuesQuery.isError || transitionsQuery.isError) {
    return <ErrorState error={stagesQuery.error ?? issuesQuery.error ?? transitionsQuery.error}
      onRetry={() => { stagesQuery.refetch(); issuesQuery.refetch(); transitionsQuery.refetch() }} />
  }

  const loading = stagesQuery.isLoading || issuesQuery.isLoading || transitionsQuery.isLoading
  const initialStage = stages.find((s) => s.is_initial)
  const allowCreate = canCreateIssue(role, project)
  const total = issuesQuery.data?.length ?? 0

  return (
    <div className="flex h-[calc(100svh-7.5rem)] min-h-[480px] flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-60">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter cards…" className="pl-8" aria-label="Filter cards" />
        </div>
        <Select value={assignee} onValueChange={setAssignee}>
          <SelectTrigger className="h-9 w-[170px]" aria-label="Assignee filter"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All assignees</SelectItem>
            <SelectItem value={userId}>Assigned to me</SelectItem>
            <SelectItem value="unassigned">Unassigned</SelectItem>
            {members.filter((m) => m.user_id !== userId).map((m) => (
              <SelectItem key={m.user_id} value={m.user_id}>{displayName(m.profile)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <MultiSelect className="w-[140px]" placeholder="Priority" value={priorities} onChange={setPriorities}
          options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_META[p].label }))} />
        <MultiSelect className="w-[140px]" placeholder="Label" value={labelFilter} onChange={setLabelFilter}
          options={labels.map((l) => ({ value: l.id, label: l.name }))} />
        <span className="text-sm text-muted-foreground">
          {filtered.length} of {total} issues{total >= BOARD_LIMIT && ` (showing latest ${BOARD_LIMIT})`}
        </span>
        {allowCreate && (
          <Button className="ml-auto" asChild><Link to="/issues/new"><Plus /> New issue</Link></Button>
        )}
      </div>

      {loading ? (
        <div className="flex gap-3 overflow-hidden">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-96 w-72 shrink-0" />)}</div>
      ) : stages.length === 0 ? (
        <EmptyState icon={KanbanSquare} title="This project has no workflow stages" description="An admin can configure stages in Workflow Settings." />
      ) : (
        <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveIssue(null)}>
          <div className="flex flex-1 gap-3 overflow-x-auto pb-2" role="region" aria-label="Issue board">
            {stages.map((stage) => (
              <Column
                key={stage.id}
                stage={stage}
                issues={byStage.get(stage.id) ?? []}
                labels={labelMap}
                members={memberMap}
                canDrag={(issue) => getAllowedTransitions({ ...ctxBase, issue }).length > 0}
                dropState={!allowedTargets ? 'idle' : allowedTargets.has(stage.id) ? 'allowed' : stage.id === activeIssue?.stage_id ? 'idle' : 'blocked'}
                onQuickCreate={allowCreate && stage.id === initialStage?.id ? () => setQuickOpen(true) : undefined}
              />
            ))}
          </div>
          <DragOverlay>
            {activeIssue && (
              <IssueCardView issue={activeIssue} labels={labelMap} overlay
                assignee={activeIssue.assignee_id ? memberMap.get(activeIssue.assignee_id)?.profile : null} />
            )}
          </DragOverlay>
        </DndContext>
      )}

      <TransitionCommentDialog stage={pendingDrop?.stage ?? null} issueKey={pendingDrop?.issue.issue_key}
        onCancel={() => setPendingDrop(null)}
        onConfirm={async (comment) => {
          const drop = pendingDrop!
          setPendingDrop(null)
          await move(drop.issue, drop.stage, comment)
        }} />
      <QuickCreateDialog open={quickOpen} onOpenChange={setQuickOpen} projectId={project.id} projectKey={project.key} />
    </div>
  )
}
