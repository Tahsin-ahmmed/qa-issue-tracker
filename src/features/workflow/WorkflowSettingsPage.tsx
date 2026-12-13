import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowDown, ArrowUp, FolderPlus, Pencil, Plus, Star, Trash2 } from 'lucide-react'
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { StageBadge } from '@/features/issues/components/Badges'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { toUserMessage } from '@/lib/errors'
import { canConfigureWorkflow } from '@/lib/permissions'
import type { StageCategory, WorkflowStage } from '@/types/domain'
import { useStages, useWorkflowMutations, type StageInput } from './api'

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

export function WorkflowSettingsPage() {
  const { role, project } = useWorkspace()
  const stagesQuery = useStages(project?.id)
  const m = useWorkflowMutations(project?.id ?? '')
  const [editing, setEditing] = useState<WorkflowStage | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  if (!canConfigureWorkflow(role)) return <NoAccess message="Only admins can configure workflows." />
  if (!project) {
    return <EmptyState icon={FolderPlus} title="No projects yet" action={<Button asChild><Link to="/projects">Go to projects</Link></Button>} />
  }

  const stages = stagesQuery.data ?? []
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

  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <PageHeader title="Workflow settings" description={`Workflow stages for ${project.name} (${project.key}).`} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Stages</CardTitle>
          <CardDescription>Each stage is a column on the board. Order them in the sequence issues usually flow. Anyone on the project can move an issue to any stage; the Activity tab records who moved it and when.</CardDescription>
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
                    description="Stages that still contain issues cannot be deleted."
                    confirmLabel="Delete" destructive
                    onConfirm={() => run(m.deleteStage.mutateAsync(s.id), 'Stage deleted')}
                  />
                </li>
              ))}
            </ol>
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
