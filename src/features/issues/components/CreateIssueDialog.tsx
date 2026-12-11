import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import {
  Box, CalendarDays, Check, ChevronDown, CircleUser, FileVideo, FlaskConical, Link2, ListOrdered, Monitor, MoreHorizontal,
  Paperclip, Tag, X,
} from 'lucide-react'
import { useEffect, useRef, useState, type ClipboardEvent, type ComponentProps, type FormEvent, type ReactNode } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { InlineSpinner } from '@/components/common/FullPageSpinner'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { addEvidenceLink, uploadEvidence } from '@/features/attachments/api'
import { AddLinkDialog } from '@/features/attachments/AttachmentsPanel'
import { filesFromDataTransfer, hasPlainText } from '@/features/attachments/clipboard'
import { ACCEPT_ATTRIBUTE, linkSource, validateUpload, type EvidenceLinkValues } from '@/features/attachments/validation'
import { useMemberMap } from '@/features/organizations/api'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { useProjectMembers } from '@/features/projects/api'
import { useLabels } from '@/features/projects/labels-api'
import { useStages } from '@/features/workflow/api'
import { toUserMessage } from '@/lib/errors'
import { canCreateIssue, ROLE_LABELS } from '@/lib/permissions'
import { qk } from '@/lib/query-keys'
import { local } from '@/lib/storage'
import { cn } from '@/lib/utils'
import type { Priority, Severity } from '@/types/domain'
import { useCreateIssue } from '../api'
import { PRIORITIES, PRIORITY_META, SEVERITIES, SEVERITY_META } from '../constants'
import { displayName, formatBytes, formatIssueKey } from '../format'
import { emptyIssueForm, issueFormSchema, type IssueFormInput, type IssueFormValues } from '../schemas'
import { assignableMembers } from './AssigneeSelect'
import { PriorityBadge, SeverityIndicator } from './Badges'

interface PendingFile {
  id: string
  file: File
  previewUrl: string | null
}

type Section = 'steps_to_reproduce' | 'expected_result' | 'actual_result'
const SECTIONS: Array<{ key: Section; label: string; placeholder: string }> = [
  { key: 'steps_to_reproduce', label: 'Steps to reproduce', placeholder: '1. Go to …\n2. Click …\n3. Observe …' },
  { key: 'expected_result', label: 'Expected result', placeholder: 'What should happen?' },
  { key: 'actual_result', label: 'Actual result', placeholder: 'What happens instead?' },
]

type ExtraField = Section | 'environment' | 'found_in_version'
const EXTRA_FIELDS: Array<{ key: ExtraField; label: string; icon: typeof Monitor }> = [
  { key: 'steps_to_reproduce', label: 'Steps to reproduce', icon: ListOrdered },
  { key: 'expected_result', label: 'Expected result', icon: ListOrdered },
  { key: 'actual_result', label: 'Actual result', icon: ListOrdered },
  { key: 'environment', label: 'Environment', icon: Monitor },
  { key: 'found_in_version', label: 'Build / version', icon: FlaskConical },
]
const EXTRA_FIELDS_KEY = 'qa.createIssue.extraFields'

/** The optional fields each user chose to show; remembered on this device. */
function loadExtraFields(): ExtraField[] {
  try {
    const parsed: unknown = JSON.parse(local.get(EXTRA_FIELDS_KEY) ?? '[]')
    return Array.isArray(parsed) ? EXTRA_FIELDS.map((f) => f.key).filter((k) => parsed.includes(k)) : []
  } catch {
    return []
  }
}

const FALLBACK_DESCRIPTION = 'See attached evidence.'

function Chip({ className, active, children, ...props }: ComponentProps<'button'> & { active?: boolean }) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-8 max-w-full items-center gap-1.5 rounded-full border bg-background px-3 text-sm whitespace-nowrap outline-none transition-colors',
        'hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent disabled:pointer-events-none disabled:opacity-60',
        active ? 'text-foreground' : 'text-muted-foreground',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}

function TextChipPopover({ icon, label, value, placeholder, children }: {
  icon: ReactNode
  label: string
  value: string
  placeholder: string
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Chip active={Boolean(value)} aria-label={label}>
          {icon}
          <span className="max-w-[180px] truncate">{value || placeholder}</span>
        </Chip>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-3">
        <p className="mb-2 text-xs font-medium text-muted-foreground">{label}</p>
        {children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  )
}

export function CreateIssueDialog({ open, onOpenChange, initialProjectId }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialProjectId?: string | null
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl"
        onInteractOutside={(e) => e.preventDefault()}
      >
        {open && <CreateIssueBody initialProjectId={initialProjectId} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function CreateIssueBody({ initialProjectId, onDone }: { initialProjectId?: string | null; onDone: () => void }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { organization, role, projects, project: currentProject } = useWorkspace()
  const creatable = projects.filter((p) => canCreateIssue(role, p))
  const [projectId, setProjectId] = useState<string | null>(
    () => creatable.find((p) => p.id === (initialProjectId ?? currentProject?.id))?.id ?? creatable[0]?.id ?? null,
  )
  const project = creatable.find((p) => p.id === projectId) ?? null

  const { data: members = [] } = useMemberMap(organization.id)
  const { data: projectMembers = [] } = useProjectMembers(project?.members_only ? project.id : null)
  const { data: labels = [] } = useLabels(project?.id)
  const { data: stages = [] } = useStages(project?.id)
  const initialStage = stages.find((s) => s.is_initial)
  const assignable = assignableMembers(members, project, projectMembers)
    .sort((a, b) => Number(b.role === 'developer') - Number(a.role === 'developer'))
  const create = useCreateIssue()

  const form = useForm<IssueFormInput, unknown, IssueFormValues>({
    resolver: zodResolver(issueFormSchema),
    defaultValues: emptyIssueForm,
  })
  const { register, control, setValue, getValues, handleSubmit, reset, setFocus, formState: { errors } } = form
  const [priority, severity, assigneeId, labelIds, dueDate, environment, version] = useWatch({
    control,
    name: ['priority', 'severity', 'assignee_id', 'label_ids', 'due_date', 'environment', 'found_in_version'],
  })

  const [files, setFiles] = useState<PendingFile[]>([])
  const [links, setLinks] = useState<EvidenceLinkValues[]>([])
  const [extras, setExtras] = useState<ExtraField[]>(loadExtraFields)
  const toggleExtra = (key: ExtraField, on: boolean) => {
    const next = EXTRA_FIELDS.map((f) => f.key).filter((k) => (k === key ? on : extras.includes(k)))
    setExtras(next)
    local.set(EXTRA_FIELDS_KEY, JSON.stringify(next))
    if (!on) setValue(key, '')
    else if (key !== 'environment' && key !== 'found_in_version') setTimeout(() => setFocus(key), 0)
  }
  const [linkOpen, setLinkOpen] = useState(false)
  const [assigneeOpen, setAssigneeOpen] = useState(false)
  const [labelsOpen, setLabelsOpen] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [createMore, setCreateMore] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)

  // Release preview object URLs when the dialog closes.
  const filesRef = useRef(files)
  useEffect(() => { filesRef.current = files }, [files])
  useEffect(() => () => filesRef.current.forEach((f) => f.previewUrl && URL.revokeObjectURL(f.previewUrl)), [])

  const addFiles = (list: File[]) => {
    const accepted: PendingFile[] = []
    for (const file of list) {
      const check = validateUpload(file)
      if (!check.ok) {
        toast.error(`${file.name}: ${check.reason}`)
        continue
      }
      accepted.push({ id: crypto.randomUUID(), file, previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null })
    }
    if (accepted.length) setFiles((prev) => [...prev, ...accepted])
  }

  const removeFile = (id: string) => setFiles((prev) => {
    const target = prev.find((f) => f.id === id)
    if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl)
    return prev.filter((f) => f.id !== id)
  })

  const onPaste = (e: ClipboardEvent) => {
    const pasted = filesFromDataTransfer(e.clipboardData)
    if (pasted.length === 0) return
    if (!hasPlainText(e.clipboardData)) e.preventDefault()
    addFiles(pasted)
  }

  const changeProject = (id: string) => {
    if (id === projectId) return
    const next = creatable.find((p) => p.id === id)
    setProjectId(id)
    setValue('label_ids', []) // labels belong to a project
    if (next?.members_only) setValue('assignee_id', null)
  }

  const submit = handleSubmit(async (values) => {
    if (!project) return
    try {
      setStatus('Creating…')
      const issue = await create.mutateAsync({ projectId: project.id, values })
      const key = formatIssueKey(project.key, issue.number)
      let failures = 0
      for (const [i, pending] of files.entries()) {
        setStatus(`Uploading ${i + 1}/${files.length}…`)
        try {
          await uploadEvidence(issue, pending.file)
        } catch (error) {
          failures++
          toast.error(`${pending.file.name}: ${toUserMessage(error)}`)
        }
      }
      for (const link of links) {
        try {
          await addEvidenceLink(issue.id, link)
        } catch (error) {
          failures++
          toast.error(toUserMessage(error))
        }
      }
      if (files.length || links.length) queryClient.invalidateQueries({ queryKey: qk.attachments(issue.id) })
      toast.success(`${key} created`, {
        description: failures ? `${failures} attachment${failures > 1 ? 's' : ''} could not be added.` : values.title,
        action: { label: 'View', onClick: () => navigate(`/issues/${key}`) },
      })
      if (createMore) {
        files.forEach((f) => f.previewUrl && URL.revokeObjectURL(f.previewUrl))
        setFiles([])
        setLinks([])
        reset({ ...emptyIssueForm, priority: values.priority, severity: values.severity, environment: values.environment, found_in_version: values.found_in_version })
        setFocus('title')
      } else {
        onDone()
      }
    } catch (error) {
      toast.error(toUserMessage(error))
    } finally {
      setStatus(null)
    }
  })

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    // A screenshot alone is a valid report: give the required description a sensible default.
    if (!getValues('description').trim() && (files.length > 0 || links.length > 0)) {
      setValue('description', FALLBACK_DESCRIPTION)
    }
    void submit(e)
  }

  if (!project) {
    return (
      <div className="grid gap-4 p-6">
        <DialogTitle>New issue</DialogTitle>
        <DialogDescription>
          {projects.length === 0 ? 'Issues belong to a project. Create a project first.' : 'You are not allowed to create issues in any active project.'}
        </DialogDescription>
        <div className="flex justify-end gap-2">
          <DialogClose asChild><Button variant="outline">Close</Button></DialogClose>
          {projects.length === 0 && <Button asChild onClick={onDone}><Link to="/projects">Go to projects</Link></Button>}
        </div>
      </div>
    )
  }

  const selectedLabels = labels.filter((l) => labelIds?.includes(l.id))
  const assignee = members.find((m) => m.user_id === assigneeId)
  const busy = status !== null
  const errorMessages = [errors.title?.message, errors.description?.message, errors.due_date?.message,
    errors.environment?.message, errors.found_in_version?.message].filter(Boolean)

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={onSubmit}
      onPaste={onPaste}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault()
          formRef.current?.requestSubmit()
        }
      }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true) } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false) }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setDragging(false)
        addFiles(filesFromDataTransfer(e.dataTransfer))
      }}
      className={cn('relative flex min-h-0 flex-1 flex-col', dragging && 'ring-2 ring-primary ring-inset')}
    >
      {/* Header: project › New issue */}
      <div className="flex items-center gap-2 px-5 pt-4 pb-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Chip active aria-label="Project">
              <Box className="size-3.5" aria-hidden />
              <span className="font-mono text-xs text-muted-foreground">{project.key}</span>
              <span className="max-w-[200px] truncate">{project.name}</span>
              {creatable.length > 1 && <ChevronDown className="size-3.5 opacity-60" aria-hidden />}
            </Chip>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
            <DropdownMenuLabel>Project</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={project.id} onValueChange={changeProject}>
              {creatable.map((p) => (
                <DropdownMenuRadioItem key={p.id} value={p.id}>
                  <span className="font-mono text-xs text-muted-foreground">{p.key}</span> {p.name}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <span className="text-muted-foreground" aria-hidden>›</span>
        <DialogTitle className="text-sm font-medium">New issue</DialogTitle>
        <DialogDescription className="sr-only">
          Report a bug. Paste or drop screenshots and recordings anywhere in this window to attach them.
        </DialogDescription>
        <DialogClose asChild>
          <Button type="button" variant="ghost" size="icon-sm" className="ml-auto" aria-label="Close"><X /></Button>
        </DialogClose>
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-3">
        <input
          {...register('title')}
          autoFocus
          placeholder="Issue title"
          aria-label="Title"
          aria-invalid={!!errors.title}
          className="w-full bg-transparent py-2 text-xl font-semibold outline-none placeholder:text-muted-foreground/70"
        />
        <Textarea
          {...register('description')}
          placeholder="Describe the problem… (paste screenshots with Ctrl+V)"
          aria-label="Description"
          aria-invalid={!!errors.description}
          className="min-h-[96px] resize-none border-0 px-0 shadow-none focus-visible:ring-0 field-sizing-content"
        />

        {files.length > 0 && (
          <ul className="mt-2 grid gap-3" aria-label="Attached files">
            {files.map((f) => (
              <li key={f.id} className="group relative w-fit max-w-full overflow-hidden rounded-md border bg-muted/40">
                {f.previewUrl ? (
                  <img src={f.previewUrl} alt={f.file.name} className="max-h-72 max-w-full object-contain" />
                ) : (
                  <div className="flex items-center gap-3 px-4 py-3 text-sm">
                    <FileVideo className="size-6 text-muted-foreground" aria-hidden />
                    <span className="truncate">{f.file.name}</span>
                  </div>
                )}
                <div className="flex items-center gap-2 border-t bg-background/90 px-2 py-1 text-xs text-muted-foreground">
                  <span className="min-w-0 flex-1 truncate">{f.file.name}</span>
                  <span>{formatBytes(f.file.size)}</span>
                </div>
                <Button type="button" variant="secondary" size="icon-xs" aria-label={`Remove ${f.file.name}`}
                  className="absolute top-2 right-2 shadow-sm" onClick={() => removeFile(f.id)} disabled={busy}><X /></Button>
              </li>
            ))}
          </ul>
        )}

        {links.length > 0 && (
          <ul className="mt-3 divide-y rounded-md border text-sm" aria-label="Attached links">
            {links.map((l, i) => (
              <li key={`${l.url}-${i}`} className="flex items-center gap-2 px-3 py-2">
                <Link2 className="size-4 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{l.title || l.url}</span>
                <span className="text-xs text-muted-foreground">{linkSource(l.url)}</span>
                <Button type="button" variant="ghost" size="icon-xs" aria-label="Remove link" disabled={busy}
                  onClick={() => setLinks((prev) => prev.filter((_, j) => j !== i))}><X /></Button>
              </li>
            ))}
          </ul>
        )}

        {SECTIONS.filter((s) => extras.includes(s.key)).map((s) => (
          <div key={s.key} className="mt-4">
            <div className="flex items-center justify-between">
              <label htmlFor={`ci-${s.key}`} className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{s.label}</label>
              <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove ${s.label}`}
                onClick={() => toggleExtra(s.key, false)}><X /></Button>
            </div>
            <Textarea id={`ci-${s.key}`} {...register(s.key)} placeholder={s.placeholder}
              className="mt-1 min-h-[72px] field-sizing-content" />
          </div>
        ))}

        {errorMessages.length > 0 && (
          <ul role="alert" className="mt-3 grid gap-0.5 text-sm text-destructive">
            {errorMessages.map((m) => <li key={m}>{m}</li>)}
          </ul>
        )}
      </div>

      {/* Property chips */}
      <div className="flex flex-wrap items-center gap-2 border-t px-5 py-3">
        {initialStage && (
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm" title="New issues always start in the first workflow stage">
            <span className="size-2.5 rounded-full" style={{ backgroundColor: initialStage.color }} aria-hidden />
            {initialStage.name}
          </span>
        )}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Chip active aria-label={`Priority: ${PRIORITY_META[priority].label}`} className="pl-2">
              <PriorityBadge priority={priority} className="border-0 bg-transparent p-0" />
            </Chip>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuLabel>Priority</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={priority} onValueChange={(v) => setValue('priority', v as Priority)}>
              {PRIORITIES.map((p) => <DropdownMenuRadioItem key={p} value={p}><PriorityBadge priority={p} /></DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Chip active aria-label={`Severity: ${SEVERITY_META[severity].label}`}>
              <SeverityIndicator severity={severity} />
            </Chip>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuLabel>Severity</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={severity} onValueChange={(v) => setValue('severity', v as Severity)}>
              {SEVERITIES.map((s) => <DropdownMenuRadioItem key={s} value={s}><SeverityIndicator severity={s} /></DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        <Popover open={assigneeOpen} onOpenChange={setAssigneeOpen}>
          <PopoverTrigger asChild>
            <Chip active={Boolean(assignee)} aria-label="Assignee">
              {assignee ? <UserAvatar profile={assignee.profile} size="sm" className="-ml-1.5 size-5" /> : <CircleUser className="size-4" aria-hidden />}
              <span className="max-w-[160px] truncate">{assignee ? displayName(assignee.profile) : 'Assignee'}</span>
            </Chip>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-64 p-0">
            <Command>
              <CommandInput placeholder="Assign to…" />
              <CommandList>
                <CommandEmpty>No members found.</CommandEmpty>
                <CommandGroup>
                  <CommandItem value="__unassigned" onSelect={() => { setValue('assignee_id', null); setAssigneeOpen(false) }}>
                    <CircleUser className="size-4" aria-hidden /> Unassigned
                    {!assigneeId && <Check className="ml-auto size-4" aria-hidden />}
                  </CommandItem>
                  {assignable.map((m) => (
                    <CommandItem key={m.user_id} value={`${displayName(m.profile)} ${m.profile?.email ?? ''} ${m.user_id}`}
                      onSelect={() => { setValue('assignee_id', m.user_id); setAssigneeOpen(false) }}>
                      <UserAvatar profile={m.profile} size="sm" className="size-5" />
                      <span className="truncate">{displayName(m.profile)}</span>
                      <span className="text-xs text-muted-foreground">{ROLE_LABELS[m.role]}</span>
                      {assigneeId === m.user_id && <Check className="ml-auto size-4" aria-hidden />}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>

        <Popover open={labelsOpen} onOpenChange={setLabelsOpen}>
          <PopoverTrigger asChild>
            <Chip active={selectedLabels.length > 0} aria-label="Labels">
              {selectedLabels.length === 0 ? (
                <><Tag className="size-4" aria-hidden /> Labels</>
              ) : (
                <>
                  <span className="flex -space-x-1" aria-hidden>
                    {selectedLabels.slice(0, 3).map((l) => <span key={l.id} className="size-2.5 rounded-full ring-2 ring-background" style={{ backgroundColor: l.color }} />)}
                  </span>
                  <span className="max-w-[180px] truncate">{selectedLabels.length <= 2 ? selectedLabels.map((l) => l.name).join(', ') : `${selectedLabels.length} labels`}</span>
                </>
              )}
            </Chip>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-64 p-0">
            <Command>
              <CommandInput placeholder="Search labels…" />
              <CommandList>
                <CommandEmpty>No labels. Admins can add labels in settings.</CommandEmpty>
                <CommandGroup>
                  {labels.map((l) => {
                    const checked = labelIds?.includes(l.id) ?? false
                    return (
                      <CommandItem key={l.id} value={`${l.name} ${l.id}`} onSelect={() =>
                        setValue('label_ids', checked ? (labelIds ?? []).filter((x) => x !== l.id) : [...(labelIds ?? []), l.id])}>
                        <span className="size-2.5 rounded-full" style={{ backgroundColor: l.color }} aria-hidden />
                        <span className="truncate">{l.name}</span>
                        {checked && <Check className="ml-auto size-4" aria-hidden />}
                      </CommandItem>
                    )
                  })}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>

        <TextChipPopover icon={<CalendarDays className="size-4" aria-hidden />} label="Due date" placeholder="Due date"
          value={dueDate ? format(parseISO(dueDate), 'MMM d, yyyy') : ''}>
          {(close) => (
            <div className="grid gap-2">
              <Input type="date" aria-label="Due date" value={dueDate ?? ''} onChange={(e) => setValue('due_date', e.target.value || null)} />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => { setValue('due_date', null); close() }}>Clear</Button>
                <Button type="button" size="sm" onClick={close}>Done</Button>
              </div>
            </div>
          )}
        </TextChipPopover>

        {extras.includes('environment') && <TextChipPopover icon={<Monitor className="size-4" aria-hidden />} label="Environment" placeholder="Environment" value={environment ?? ''}>
          {(close) => (
            <Input autoFocus placeholder="e.g. Chrome 131 / Windows 11 / staging" aria-label="Environment" {...register('environment')}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); close() } }} />
          )}
        </TextChipPopover>}

        {extras.includes('found_in_version') && <TextChipPopover icon={<FlaskConical className="size-4" aria-hidden />} label="Build / version" placeholder="Build" value={version ?? ''}>
          {(close) => (
            <Input autoFocus placeholder="e.g. 2.4.1 (build 318)" aria-label="Build / version" {...register('found_in_version')}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); close() } }} />
          )}
        </TextChipPopover>}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Chip aria-label="More fields" title="Show or hide optional fields" className="px-2.5">
              <MoreHorizontal className="size-4" aria-hidden />
            </Chip>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuLabel>Show fields</DropdownMenuLabel>
            {EXTRA_FIELDS.map((f) => (
              <DropdownMenuCheckboxItem key={f.key} checked={extras.includes(f.key)}
                onCheckedChange={(on) => toggleExtra(f.key, on === true)} onSelect={(e) => e.preventDefault()}>
                <f.icon className="size-4 text-muted-foreground" aria-hidden /> {f.label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Footer */}
      <div className="flex items-center gap-2 border-t px-5 py-3">
        <Button type="button" variant="outline" size="icon" className="rounded-full" aria-label="Attach files"
          title="Attach screenshots or recordings" onClick={() => fileInput.current?.click()} disabled={busy}>
          <Paperclip />
        </Button>
        <input ref={fileInput} type="file" multiple accept={ACCEPT_ATTRIBUTE} className="hidden" aria-hidden tabIndex={-1}
          onChange={(e) => { addFiles(Array.from(e.target.files ?? [])); e.target.value = '' }} />
        <Button type="button" variant="outline" size="icon" className="rounded-full" aria-label="Add link"
          title="Add a link (Loom, Google Drive…)" onClick={() => setLinkOpen(true)} disabled={busy}>
          <Link2 />
        </Button>
        <span className="hidden text-xs text-muted-foreground md:inline">Paste or drop images &amp; videos · max 25 MB</span>

        <label className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
          <Switch checked={createMore} onCheckedChange={setCreateMore} aria-label="Create more" />
          Create more
        </label>
        <Button type="submit" disabled={busy} title="Ctrl+Enter">
          {busy && <InlineSpinner />} {status ?? 'Create issue'}
        </Button>
      </div>

      {dragging && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-primary/5 text-sm font-medium text-primary">
          Drop files to attach
        </div>
      )}

      <AddLinkDialog open={linkOpen} onOpenChange={setLinkOpen} onSubmit={async (v) => {
        setLinks((prev) => [...prev, v])
        setLinkOpen(false)
      }} />
    </form>
  )
}
