import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowDown, ArrowRight, ArrowUp, FolderPlus, Pencil, Plus, Star, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'
import { ColorInput } from '@/components/common/ColorInput'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { FormField } from '@/components/common/FormField'
import { InlineSpinner } from '@/components/common/FullPageSpinner'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState, ErrorState, NoAccess, TableSkeleton } from '@/components/common/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { StageBadge } from '@/features/issues/components/Badges'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { toUserMessage } from '@/lib/errors'
import { canConfigureWorkflow, ROLE_LABELS } from '@/lib/permissions'
import type { OrgRole, StageCategory, WorkflowStage, WorkflowTransition } from '@/types/domain'
import { useStages, useTransitions, useWorkflowMutations, type StageInput } from './api'

const CATEGORY_LABELS: Record<StageCategory, string> = { open: 'Open', in_progress: 'In progress', done: 'Done' }

const stageSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  category: z.enum(['open', 'in_progress', 'done']),
  is_terminal: z.boolean(),
  is_qa_queue: z.boolean(),
  qa_outcome: z.enum(['none', 'passed', 'failed']),
})
type StageForm = z.infer<typeof stageSchema>

function StageDialog({ stage, open, onOpenChange, onSave }: {
  stage: WorkflowStage | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSave: (input: StageInput) => Promise<void>
}) {
  const { register, control, handleSubmit, formState: { errors, isSubmitting } } = useForm<StageForm>({
    resolver: zodResolver(stageSchema),
    values: {
      name: stage?.name ?? '',
      color: stage?.color ?? '#3b82f6',
      category: stage?.category ?? 'in_progress',
      is_terminal: stage?.is_terminal ?? false,
      is_qa_queue: stage?.is_qa_queue ?? false,
      qa_outcome: stage?.qa_outcome ?? 'none',
    },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form noValidate className="grid gap-4" onSubmit={handleSubmit(({ qa_outcome, ...v }) => onSave({ ...v, qa_outcome: qa_outcome === 'none' ? null : qa_outcome }))}>
          <DialogHeader>
            <DialogTitle>{stage ? `Edit "${stage.name}"` : 'Add stage'}</DialogTitle>
            <DialogDescription>Stage category drives dashboard aggregation (open / in progress / done).</DialogDescription>
          </DialogHeader>
          <FormField id="stage-name" label="Name" error={errors.name?.message} required>
            <Input id="stage-name" autoFocus {...register('name')} />
          </FormField>
          <FormField id="stage-color" label="Color">
            <Controller control={control} name="color" render={({ field }) => <ColorInput id="stage-color" value={field.value} onChange={field.onChange} />} />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField id="stage-category" label="Category">
              <Controller control={control} name="category" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="stage-category" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{(Object.keys(CATEGORY_LABELS) as StageCategory[]).map((c) => <SelectItem key={c} value={c}>{CATEGORY_LABELS[c]}</SelectItem>)}</SelectContent>
                </Select>
              )} />
            </FormField>
            <FormField id="stage-outcome" label="QA outcome" hint="Entering this stage is a QA verdict">
              <Controller control={control} name="qa_outcome" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="stage-outcome" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    <SelectItem value="passed">QA Passed</SelectItem>
                    <SelectItem value="failed">QA Failed (requires reason)</SelectItem>
                  </SelectContent>
                </Select>
              )} />
            </FormField>
          </div>
          <div className="grid gap-3 rounded-md border p-3">
            <Controller control={control} name="is_terminal" render={({ field }) => (
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="stage-terminal" className="grid gap-0.5">Terminal stage<span className="text-xs font-normal text-muted-foreground">Counts as closed on the dashboard.</span></Label>
                <Switch id="stage-terminal" checked={field.value} onCheckedChange={field.onChange} />
              </div>
            )} />
            <Controller control={control} name="is_qa_queue" render={({ field }) => (
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="stage-qa" className="grid gap-0.5">QA queue<span className="text-xs font-normal text-muted-foreground">Counts as "QA pending" on the dashboard.</span></Label>
                <Switch id="stage-qa" checked={field.value} onCheckedChange={field.onChange} />
              </div>
            )} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting && <InlineSpinner />} Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const ROLES: OrgRole[] = ['admin', 'qa', 'developer']

function TransitionRow({ t, stages, onUpdate, onDelete }: {
  t: WorkflowTransition
  stages: Map<string, WorkflowStage>
  onUpdate: (patch: Partial<Pick<WorkflowTransition, 'allowed_roles' | 'requires_comment'>>) => void
  onDelete: () => Promise<unknown>
}) {
  const from = stages.get(t.from_stage_id)
  const to = stages.get(t.to_stage_id)
  if (!from || !to) return null
  return (
    <li className="flex flex-wrap items-center gap-3 py-2.5">
      <span className="flex min-w-[260px] flex-1 items-center gap-2">
        <StageBadge name={from.name} color={from.color} />
        <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
        <StageBadge name={to.name} color={to.color} />
      </span>
      <span className="flex items-center gap-3 text-sm" role="group" aria-label="Allowed roles">
        {ROLES.map((r) => {
          const id = `${t.id}-${r}`
          const checked = r === 'admin' || t.allowed_roles.includes(r)
          return (
            <span key={r} className="flex items-center gap-1.5">
              <Checkbox id={id} checked={checked} disabled={r === 'admin'}
                onCheckedChange={(v) => {
                  const next = v ? [...new Set([...t.allowed_roles, r])] : t.allowed_roles.filter((x) => x !== r)
                  onUpdate({ allowed_roles: next.length ? next : ['admin'] })
                }} />
              <Label htmlFor={id} className="font-normal">{ROLE_LABELS[r]}</Label>
            </span>
          )
        })}
      </span>
      <span className="flex items-center gap-2 text-sm">
        <Switch id={`${t.id}-comment`} checked={t.requires_comment || to.qa_outcome === 'failed'} disabled={to.qa_outcome === 'failed'}
          onCheckedChange={(v) => onUpdate({ requires_comment: v })} />
        <Label htmlFor={`${t.id}-comment`} className="font-normal">Require comment</Label>
      </span>
      <ConfirmDialog
        trigger={<Button variant="ghost" size="icon-sm" aria-label={`Remove transition ${from.name} to ${to.name}`}><Trash2 /></Button>}
        title="Remove transition?" description={`Issues will no longer be able to move from ${from.name} to ${to.name}.`}
        confirmLabel="Remove" destructive onConfirm={onDelete}
      />
    </li>
  )
}

export function WorkflowSettingsPage() {
  const { role, project } = useWorkspace()
  const stagesQuery = useStages(project?.id)
  const transitionsQuery = useTransitions(project?.id)
  const m = useWorkflowMutations(project?.id ?? '')
  const [editing, setEditing] = useState<WorkflowStage | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [newFrom, setNewFrom] = useState('')
  const [newTo, setNewTo] = useState('')

  if (!canConfigureWorkflow(role)) return <NoAccess message="Only admins can configure workflows." />
  if (!project) {
    return <EmptyState icon={FolderPlus} title="No projects yet" action={<Button asChild><Link to="/projects">Go to projects</Link></Button>} />
  }

  const stages = stagesQuery.data ?? []
  const transitions = transitionsQuery.data ?? []
  const stageMap = new Map(stages.map((s) => [s.id, s]))
  const run = async (p: Promise<unknown>, success?: string) => {
    try {
      await p
      if (success) toast.success(success)
    } catch (error) {
      toast.error(toUserMessage(error))
    }
  }
  const moveStage = (index: number, delta: number) => {
    const ids = stages.map((s) => s.id)
    const [item] = ids.splice(index, 1)
    ids.splice(index + delta, 0, item)
    void run(m.reorder.mutateAsync(ids))
  }
  const sortedTransitions = [...transitions].sort((a, b) =>
    (stageMap.get(a.from_stage_id)?.position ?? 0) - (stageMap.get(b.from_stage_id)?.position ?? 0) ||
    (stageMap.get(a.to_stage_id)?.position ?? 0) - (stageMap.get(b.to_stage_id)?.position ?? 0))
  const exists = transitions.some((t) => t.from_stage_id === newFrom && t.to_stage_id === newTo)

  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <PageHeader title="Workflow settings" description={`Stages and allowed transitions for ${project.name} (${project.key}).`} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Stages</CardTitle>
          <CardDescription>Each stage is a column on the board. Order them in the sequence issues usually flow.</CardDescription>
          <CardAction>
            <Button size="sm" onClick={() => { setEditing(null); setDialogOpen(true) }}><Plus /> Add stage</Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {stagesQuery.isLoading ? <TableSkeleton rows={6} columns={3} /> : stagesQuery.isError ? (
            <ErrorState error={stagesQuery.error} onRetry={() => stagesQuery.refetch()} />
          ) : (
            <ol className="divide-y rounded-md border">
              {stages.map((s, i) => (
                <li key={s.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <span className="flex flex-col">
                    <Button variant="ghost" size="icon-xs" disabled={i === 0 || m.reorder.isPending} onClick={() => moveStage(i, -1)} aria-label={`Move ${s.name} up`}><ArrowUp /></Button>
                    <Button variant="ghost" size="icon-xs" disabled={i === stages.length - 1 || m.reorder.isPending} onClick={() => moveStage(i, 1)} aria-label={`Move ${s.name} down`}><ArrowDown /></Button>
                  </span>
                  <StageBadge name={s.name} color={s.color} />
                  <span className="flex flex-1 flex-wrap gap-1.5">
                    <Badge variant="outline">{CATEGORY_LABELS[s.category]}</Badge>
                    {s.is_initial && <Badge>Initial</Badge>}
                    {s.is_terminal && <Badge variant="secondary">Terminal</Badge>}
                    {s.is_qa_queue && <Badge variant="secondary">QA queue</Badge>}
                    {s.qa_outcome === 'passed' && <Badge className="bg-emerald-600">QA Passed</Badge>}
                    {s.qa_outcome === 'failed' && <Badge variant="destructive">QA Failed</Badge>}
                  </span>
                  {!s.is_initial && (
                    <Button variant="ghost" size="sm" onClick={() => run(m.setInitial.mutateAsync(s.id), `${s.name} is now the initial stage`)}>
                      <Star /> Make initial
                    </Button>
                  )}
                  <Button variant="ghost" size="icon-sm" onClick={() => { setEditing(s); setDialogOpen(true) }} aria-label={`Edit ${s.name}`}><Pencil /></Button>
                  <ConfirmDialog
                    trigger={<Button variant="ghost" size="icon-sm" disabled={s.is_initial} aria-label={`Delete ${s.name}`}><Trash2 /></Button>}
                    title={`Delete "${s.name}"?`}
                    description="Stages that still contain issues cannot be deleted. Transitions to and from this stage are removed."
                    confirmLabel="Delete" destructive
                    onConfirm={() => run(m.deleteStage.mutateAsync(s.id), 'Stage deleted')}
                  />
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Transitions</CardTitle>
          <CardDescription>
            Only these moves are allowed. Admins can always perform a configured transition. Developers can only move issues assigned to them,
            and can't mark issues QA Passed unless the project allows it.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex flex-wrap items-end gap-2 rounded-md border bg-muted/30 p-3">
            <div className="grid gap-1.5">
              <Label htmlFor="t-from">From</Label>
              <Select value={newFrom} onValueChange={setNewFrom}>
                <SelectTrigger id="t-from" className="w-[190px]"><SelectValue placeholder="Select stage" /></SelectTrigger>
                <SelectContent>{stages.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <ArrowRight className="mb-2.5 size-4 text-muted-foreground" aria-hidden />
            <div className="grid gap-1.5">
              <Label htmlFor="t-to">To</Label>
              <Select value={newTo} onValueChange={setNewTo}>
                <SelectTrigger id="t-to" className="w-[190px]"><SelectValue placeholder="Select stage" /></SelectTrigger>
                <SelectContent>{stages.filter((s) => s.id !== newFrom).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <Button disabled={!newFrom || !newTo || newFrom === newTo || exists || m.addTransition.isPending}
              onClick={() => run(m.addTransition.mutateAsync({ from_stage_id: newFrom, to_stage_id: newTo, allowed_roles: ['admin', 'qa', 'developer'], requires_comment: false })
                .then(() => { setNewFrom(''); setNewTo('') }), 'Transition added')}>
              <Plus /> Add transition
            </Button>
            {exists && <span className="text-xs text-muted-foreground">This transition already exists.</span>}
          </div>
          {transitionsQuery.isLoading ? <TableSkeleton rows={5} columns={3} /> : sortedTransitions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No transitions: issues cannot change stage.</p>
          ) : (
            <ul className="divide-y">
              {sortedTransitions.map((t) => (
                <TransitionRow key={t.id} t={t} stages={stageMap}
                  onUpdate={(patch) => void run(m.updateTransition.mutateAsync({ id: t.id, patch }))}
                  onDelete={() => run(m.deleteTransition.mutateAsync(t.id), 'Transition removed')} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <StageDialog stage={editing} open={dialogOpen} onOpenChange={setDialogOpen} onSave={async (input) => {
        try {
          if (editing) await m.updateStage.mutateAsync({ id: editing.id, input })
          else await m.createStage.mutateAsync({ input, position: stages.length })
          toast.success(editing ? 'Stage updated' : 'Stage added')
          setDialogOpen(false)
        } catch (error) {
          toast.error(toUserMessage(error))
        }
      }} />
    </div>
  )
}
