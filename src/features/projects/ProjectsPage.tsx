import { zodResolver } from '@hookform/resolvers/zod'
import { format } from 'date-fns'
import { Archive, ArchiveRestore, FolderKanban, KanbanSquare, Plus, Settings2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { FormField } from '@/components/common/FormField'
import { InlineSpinner } from '@/components/common/FullPageSpinner'
import { PageHeader } from '@/components/common/PageHeader'
import { CardsSkeleton, EmptyState } from '@/components/common/States'
import { UserLabel } from '@/components/common/UserAvatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useOrgMembers } from '@/features/organizations/api'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { toUserMessage } from '@/lib/errors'
import { canManageProjects, ROLE_LABELS } from '@/lib/permissions'
import type { Project } from '@/types/domain'
import { useCreateProject, useProjectMembers, useSetProjectMember, useUpdateProject } from './api'
import { projectSchema, suggestProjectKey, type ProjectValues } from './schemas'

function CreateProjectDialog({ open, onOpenChange, orgId, onCreated }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  orgId: string
  onCreated: (project: Project) => void
}) {
  const create = useCreateProject(orgId)
  const [keyTouched, setKeyTouched] = useState(false)
  const { register, handleSubmit, watch, setValue, reset, formState: { errors, isSubmitting } } = useForm<ProjectValues>({
    resolver: zodResolver(projectSchema),
    defaultValues: { name: '', key: '', description: '' },
  })
  const name = watch('name')
  useEffect(() => {
    if (!keyTouched) setValue('key', suggestProjectKey(name))
  }, [name, keyTouched, setValue])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form noValidate className="grid gap-4" onSubmit={handleSubmit(async (values) => {
          try {
            const project = await create.mutateAsync(values)
            toast.success(`Created ${project.name} with the default QA workflow`)
            reset()
            setKeyTouched(false)
            onOpenChange(false)
            onCreated(project)
          } catch (error) {
            toast.error(toUserMessage(error))
          }
        })}>
          <DialogHeader>
            <DialogTitle>Create project</DialogTitle>
            <DialogDescription>New projects get the default 8-stage QA workflow and starter labels.</DialogDescription>
          </DialogHeader>
          <FormField id="p-name" label="Name" error={errors.name?.message} required>
            <Input id="p-name" placeholder="e.g. Website" autoFocus {...register('name')} />
          </FormField>
          <FormField id="p-key" label="Key" error={errors.key?.message} hint="Prefix for issue IDs, e.g. WEB-0001. Cannot be changed later." required>
            <Input id="p-key" className="font-mono uppercase" maxLength={10} {...register('key', { onChange: () => setKeyTouched(true) })} />
          </FormField>
          <FormField id="p-desc" label="Description" error={errors.description?.message}>
            <Textarea id="p-desc" rows={3} {...register('description')} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting && <InlineSpinner />} Create project</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ProjectSettingsDialog({ project, onOpenChange }: { project: Project | null; onOpenChange: (open: boolean) => void }) {
  const { organization } = useWorkspace()
  const update = useUpdateProject(organization.id)
  const { data: members = [] } = useOrgMembers(organization.id)
  const { data: projectMembers = [] } = useProjectMembers(project?.id)
  const setMember = useSetProjectMember(project ?? { id: '', organization_id: organization.id })
  const { register, handleSubmit, reset, formState: { errors, isSubmitting, isDirty } } = useForm<Omit<ProjectValues, 'key'>>({
    resolver: zodResolver(projectSchema.omit({ key: true })),
  })
  useEffect(() => {
    if (project) reset({ name: project.name, description: project.description })
  }, [project, reset])
  if (!project) return null

  const toggle = async (patch: Parameters<typeof update.mutateAsync>[0]['patch'], message: string) => {
    try {
      await update.mutateAsync({ id: project.id, patch })
      toast.success(message)
    } catch (error) {
      toast.error(toUserMessage(error))
    }
  }
  const memberIds = new Set(projectMembers.map((m) => m.user_id))

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Project settings · {project.key}</DialogTitle>
          <DialogDescription>Changes apply immediately for everyone in the project.</DialogDescription>
        </DialogHeader>
        <form noValidate className="grid gap-3" onSubmit={handleSubmit((v) => toggle(v, 'Project updated'))}>
          <FormField id="ps-name" label="Name" error={errors.name?.message}><Input id="ps-name" {...register('name')} /></FormField>
          <FormField id="ps-desc" label="Description" error={errors.description?.message}><Textarea id="ps-desc" rows={2} {...register('description')} /></FormField>
          <div className="flex justify-end"><Button type="submit" size="sm" disabled={!isDirty || isSubmitting}>Save details</Button></div>
        </form>
        <Separator />
        <div className="grid gap-3">
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="ps-devcreate" className="grid gap-0.5">Developers can create issues<span className="text-xs font-normal text-muted-foreground">Otherwise only admins and QA engineers can report bugs.</span></Label>
            <Switch id="ps-devcreate" checked={project.allow_developer_create_issues}
              onCheckedChange={(v) => toggle({ allow_developer_create_issues: v }, 'Setting saved')} />
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="ps-devverify" className="grid gap-0.5">Developers can mark issues QA Passed<span className="text-xs font-normal text-muted-foreground">Off by default: QA verification is reserved for QA engineers and admins.</span></Label>
            <Switch id="ps-devverify" checked={project.allow_developer_qa_verify}
              onCheckedChange={(v) => toggle({ allow_developer_qa_verify: v }, 'Setting saved')} />
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="ps-members" className="grid gap-0.5">Restrict to project members<span className="text-xs font-normal text-muted-foreground">Only admins and the members selected below can see this project.</span></Label>
            <Switch id="ps-members" checked={project.members_only}
              onCheckedChange={(v) => toggle({ members_only: v }, v ? 'Project restricted to members' : 'Project visible to the whole organization')} />
          </div>
        </div>
        {project.members_only && (
          <div className="grid gap-2">
            <p className="text-sm font-medium">Project members</p>
            <ul className="max-h-60 divide-y overflow-y-auto rounded-md border">
              {members.map((m) => (
                <li key={m.user_id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <Checkbox id={`pm-${m.user_id}`} checked={m.role === 'admin' || memberIds.has(m.user_id)} disabled={m.role === 'admin' || setMember.isPending}
                    onCheckedChange={(v) => setMember.mutate({ userId: m.user_id, member: Boolean(v) }, { onError: (e) => toast.error(toUserMessage(e)) })} />
                  <label htmlFor={`pm-${m.user_id}`} className="flex-1"><UserLabel profile={m.profile} /></label>
                  <span className="text-xs text-muted-foreground">{m.role === 'admin' ? 'Admin (always)' : ROLE_LABELS[m.role]}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <Separator />
        <DialogFooter className="sm:justify-between">
          {project.status === 'active' ? (
            <Button variant="outline" onClick={() => toggle({ status: 'archived' }, 'Project archived')}><Archive /> Archive project</Button>
          ) : (
            <Button variant="outline" onClick={() => toggle({ status: 'active' }, 'Project restored')}><ArchiveRestore /> Restore project</Button>
          )}
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ProjectsPage() {
  const navigate = useNavigate()
  const { organization, role, projects, projectsLoading, project: current, setProject } = useWorkspace()
  const [creating, setCreating] = useState(false)
  const [settingsFor, setSettingsFor] = useState<string | null>(null)
  const admin = canManageProjects(role)
  const settingsProject = projects.find((p) => p.id === settingsFor) ?? null
  const sorted = [...projects].sort((a, b) => Number(a.status === 'archived') - Number(b.status === 'archived') || a.name.localeCompare(b.name))

  return (
    <div className="grid gap-4">
      <PageHeader title="Projects" description={`Projects in ${organization.name}.`}
        actions={admin && <Button onClick={() => setCreating(true)}><Plus /> New project</Button>} />
      {projectsLoading ? <CardsSkeleton count={3} /> : projects.length === 0 ? (
        <EmptyState icon={FolderKanban} title="No projects yet"
          description={admin ? 'Create your first project, e.g. Website, Mobile App or Backend API.' : 'An admin needs to create a project, or add you to one.'}
          action={admin && <Button onClick={() => setCreating(true)}><Plus /> Create project</Button>} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {sorted.map((p) => (
            <Card key={p.id} className={p.id === current?.id ? 'border-primary/50 ring-1 ring-primary/20' : undefined}>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-accent px-1.5 py-0.5 font-mono text-xs font-semibold text-accent-foreground">{p.key}</span>
                  {p.status === 'archived' && <Badge variant="secondary">Archived</Badge>}
                  {p.members_only && <Badge variant="outline">Members only</Badge>}
                  {p.id === current?.id && <Badge variant="outline" className="ml-auto border-primary/40 text-primary">Current</Badge>}
                </div>
                <CardTitle className="mt-1 text-base">{p.name}</CardTitle>
                <CardDescription className="line-clamp-2 min-h-10">{p.description || 'No description'}</CardDescription>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                {p.issue_counter} issue{p.issue_counter === 1 ? '' : 's'} reported · created {format(new Date(p.created_at), 'MMM d, yyyy')}
              </CardContent>
              <CardFooter className="gap-2">
                <Button variant="outline" size="sm" onClick={() => { setProject(p.id); navigate('/issues?view=board') }}><KanbanSquare /> Open board</Button>
                {p.id !== current?.id && <Button variant="ghost" size="sm" onClick={() => setProject(p.id)}>Make current</Button>}
                {admin && <Button variant="ghost" size="icon-sm" className="ml-auto" onClick={() => setSettingsFor(p.id)} aria-label={`${p.name} settings`}><Settings2 /></Button>}
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
      <CreateProjectDialog open={creating} onOpenChange={setCreating} orgId={organization.id} onCreated={(p) => setProject(p.id)} />
      <ProjectSettingsDialog project={settingsProject} onOpenChange={(o) => !o && setSettingsFor(null)} />
    </div>
  )
}
