import { zodResolver } from '@hookform/resolvers/zod'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { ColorInput } from '@/components/common/ColorInput'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { FormField } from '@/components/common/FormField'
import { InlineSpinner } from '@/components/common/FullPageSpinner'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState, TableSkeleton } from '@/components/common/States'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { LabelChip, PriorityBadge, SeverityIndicator } from '@/features/issues/components/Badges'
import { PRIORITIES, SEVERITIES } from '@/features/issues/constants'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { useLabelMutations, useLabels } from '@/features/projects/labels-api'
import { toUserMessage } from '@/lib/errors'
import { canManageLabels } from '@/lib/permissions'
import type { Label } from '@/types/domain'

const labelSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
})
type LabelValues = z.infer<typeof labelSchema>

const PRIORITY_HELP: Record<string, string> = {
  critical: 'Fix immediately; drop other work.',
  high: 'Fix in the current iteration.',
  medium: 'Schedule normally.',
  low: 'Fix when convenient.',
}
const SEVERITY_HELP: Record<string, string> = {
  blocker: 'Blocks testing or release; no workaround.',
  critical: 'Crash, data loss or security impact.',
  major: 'Major feature broken; workaround exists.',
  minor: 'Minor functional issue.',
  trivial: 'Cosmetic or typo.',
}

export function LabelsSettingsPage() {
  const { role, project } = useWorkspace()
  const admin = canManageLabels(role)
  const { data: labels = [], isLoading } = useLabels(project?.id)
  const m = useLabelMutations(project?.id ?? '')
  const [editing, setEditing] = useState<Label | null>(null)
  const [open, setOpen] = useState(false)
  const { register, control, handleSubmit, formState: { errors, isSubmitting } } = useForm<LabelValues>({
    resolver: zodResolver(labelSchema),
    values: { name: editing?.name ?? '', color: editing?.color ?? '#3b82f6' },
  })

  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <PageHeader title="Labels & priorities" description={project ? `Labels for ${project.name}. Priority and severity levels are shared by all projects.` : undefined} />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Labels</CardTitle>
          <CardDescription>{admin ? 'Labels categorize issues within this project.' : 'Only admins can manage labels.'}</CardDescription>
          {admin && project && <CardAction><Button size="sm" onClick={() => { setEditing(null); setOpen(true) }}><Plus /> New label</Button></CardAction>}
        </CardHeader>
        <CardContent>
          {!project ? <EmptyState title="No project selected" /> : isLoading ? <TableSkeleton rows={4} columns={2} /> : labels.length === 0 ? (
            <p className="text-sm text-muted-foreground">No labels yet.</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {labels.map((l) => (
                <li key={l.id} className="flex items-center gap-3 px-3 py-2">
                  <LabelChip label={l} />
                  <span className="flex-1 font-mono text-xs text-muted-foreground">{l.color}</span>
                  {admin && (
                    <>
                      <Button variant="ghost" size="icon-sm" onClick={() => { setEditing(l); setOpen(true) }} aria-label={`Edit ${l.name}`}><Pencil /></Button>
                      <ConfirmDialog
                        trigger={<Button variant="ghost" size="icon-sm" aria-label={`Delete ${l.name}`}><Trash2 /></Button>}
                        title={`Delete label "${l.name}"?`} description="It will be removed from every issue in this project." confirmLabel="Delete" destructive
                        onConfirm={() => m.remove.mutateAsync(l.id).then(() => { toast.success('Label deleted') }, (e) => { toast.error(toUserMessage(e)) })}
                      />
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Priority</CardTitle><CardDescription>How soon it should be fixed.</CardDescription></CardHeader>
          <CardContent><ul className="grid gap-3">{PRIORITIES.map((p) => (
            <li key={p} className="flex items-center gap-3 text-sm"><span className="w-24"><PriorityBadge priority={p} /></span><span className="text-muted-foreground">{PRIORITY_HELP[p]}</span></li>
          ))}</ul></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Severity</CardTitle><CardDescription>How badly the product is affected.</CardDescription></CardHeader>
          <CardContent><ul className="grid gap-3">{SEVERITIES.map((s) => (
            <li key={s} className="flex items-center gap-3 text-sm"><span className="w-24"><SeverityIndicator severity={s} /></span><span className="text-muted-foreground">{SEVERITY_HELP[s]}</span></li>
          ))}</ul></CardContent>
        </Card>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form noValidate className="grid gap-4" onSubmit={handleSubmit(async (values) => {
            try {
              if (editing) await m.update.mutateAsync({ id: editing.id, input: values })
              else await m.create.mutateAsync(values)
              toast.success(editing ? 'Label updated' : 'Label created')
              setOpen(false)
            } catch (error) {
              toast.error(toUserMessage(error))
            }
          })}>
            <DialogHeader><DialogTitle>{editing ? 'Edit label' : 'New label'}</DialogTitle></DialogHeader>
            <FormField id="label-name" label="Name" error={errors.name?.message} required><Input id="label-name" autoFocus {...register('name')} /></FormField>
            <FormField id="label-color" label="Color">
              <Controller control={control} name="color" render={({ field }) => <ColorInput id="label-color" value={field.value} onChange={field.onChange} />} />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={isSubmitting}>{isSubmitting && <InlineSpinner />} Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
