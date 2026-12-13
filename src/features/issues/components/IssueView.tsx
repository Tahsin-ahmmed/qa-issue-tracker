import { format, formatDistanceToNow } from 'date-fns'
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, ChevronRight, Link2, Plus, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { MultiSelect } from '@/components/common/MultiSelect'
import { UserLabel } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { AttachmentsPanel } from '@/features/attachments/AttachmentsPanel'
import { useUserId } from '@/features/auth/AuthProvider'
import { CommentsPanel } from '@/features/comments/CommentsPanel'
import { useComments } from '@/features/comments/api'
import { useMemberMap } from '@/features/organizations/api'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { useProjectMembers } from '@/features/projects/api'
import { useLabels } from '@/features/projects/labels-api'
import { TransitionMenu } from '@/features/workflow/components/TransitionMenu'
import { useStages, useTransitions } from '@/features/workflow/api'
import { toUserMessage } from '@/lib/errors'
import { canArchiveIssue, canEditIssue } from '@/lib/permissions'
import { cn } from '@/lib/utils'
import type { IssueListItem, Priority, Severity } from '@/types/domain'
import { useArchiveIssue, useSetIssueLabels, useUpdateIssue, type IssuePatch } from '../api'
import { PRIORITIES, SEVERITIES } from '../constants'
import { ActivityTimeline } from './ActivityTimeline'
import { AssigneeSelect, assignableMembers } from './AssigneeSelect'
import { LabelChip, PriorityBadge, SeverityIndicator } from './Badges'
import { neighbours, readIssueNav } from '../navigation'
import { useIssueRealtime } from '../realtime'
import { RelatedIssues } from './RelatedIssues'

type Save = (value: string) => Promise<boolean>

/** Click-to-edit text block (multi-line). Ctrl+Enter saves, Esc cancels. */
function EditableText({ label, value, editable, placeholder, onSave, heading = true, startEditing = false, onDismiss }: {
  label: string
  value: string
  editable: boolean
  placeholder: string
  onSave: Save
  heading?: boolean
  /** Open straight into edit mode (used when a section is added). */
  startEditing?: boolean
  /** Called when editing is cancelled while the field is still empty. */
  onDismiss?: () => void
}) {
  const [editing, setEditingState] = useState(startEditing)
  const setEditing = (on: boolean) => {
    setEditingState(on)
    if (!on && !value.trim()) onDismiss?.()
  }
  const [draft, setDraft] = useState(value)
  const [saving, setSaving] = useState(false)
  if (!editable && !value.trim()) return null

  const save = async () => {
    if (draft === value) return setEditing(false)
    setSaving(true)
    const ok = await onSave(draft)
    setSaving(false)
    if (ok) setEditing(false)
  }

  return (
    <section>
      {heading && <h3 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</h3>}
      {editing ? (
        <div className="grid gap-2">
          <Textarea autoFocus value={draft} aria-label={label} className="min-h-[96px] field-sizing-content"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') { e.stopPropagation(); setEditing(false) }
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); void save() }
            }} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>Cancel</Button>
            <Button type="button" size="sm" onClick={save} disabled={saving}>Save</Button>
          </div>
        </div>
      ) : (
        <div
          role={editable ? 'button' : undefined}
          tabIndex={editable ? 0 : undefined}
          aria-label={editable ? `Edit ${label.toLowerCase()}` : undefined}
          onClick={editable ? () => { setDraft(value); setEditing(true) } : undefined}
          onKeyDown={editable ? (e) => { if (e.key === 'Enter') { e.preventDefault(); setDraft(value); setEditing(true) } } : undefined}
          className={cn('-mx-2 rounded-md px-2 py-1 text-sm break-words whitespace-pre-wrap',
            editable && 'cursor-text outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring')}
        >
          {value.trim() ? value : <span className="text-muted-foreground">{placeholder}</span>}
        </div>
      )}
    </section>
  )
}

function EditableTitle({ value, editable, onSave, className }: { value: string; editable: boolean; onSave: Save; className?: string }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  if (editing) {
    const commit = async () => {
      if (draft.trim() === value) return setEditing(false)
      if (await onSave(draft.trim())) setEditing(false)
    }
    return (
      <Input autoFocus value={draft} aria-label="Title" onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); void commit() }
          if (e.key === 'Escape') { e.stopPropagation(); setEditing(false) }
        }}
        className={cn('h-auto py-1 font-semibold md:text-xl', className)} />
    )
  }
  return (
    <h2
      role={editable ? 'button' : undefined}
      tabIndex={editable ? 0 : undefined}
      title={editable ? 'Click to edit' : undefined}
      onClick={editable ? () => { setDraft(value); setEditing(true) } : undefined}
      onKeyDown={editable ? (e) => { if (e.key === 'Enter') { setDraft(value); setEditing(true) } } : undefined}
      className={cn('-mx-2 rounded-md px-2 py-1 font-semibold tracking-tight break-words',
        editable && 'cursor-text outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring', className)}
    >
      {value}
    </h2>
  )
}

/** Single-line field saved on blur or Enter. */
function InlineInput({ value, editable, placeholder, label, onSave }: {
  value: string
  editable: boolean
  placeholder: string
  label: string
  onSave: Save
}) {
  if (!editable) return value ? <span className="break-words">{value}</span> : <span className="text-muted-foreground">—</span>
  return (
    <Input key={value} defaultValue={value} placeholder={placeholder} aria-label={label} className="h-8"
      onBlur={(e) => { const v = e.target.value.trim(); if (v !== value) void onSave(v) }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.value = value; e.currentTarget.blur() }
      }} />
  )
}

type OptionalSection = 'steps_to_reproduce' | 'expected_result' | 'actual_result'
const OPTIONAL_SECTIONS: Array<{ key: OptionalSection; label: string; placeholder: string }> = [
  { key: 'steps_to_reproduce', label: 'Steps to reproduce', placeholder: '1. Go to …' },
  { key: 'expected_result', label: 'Expected result', placeholder: 'What should happen?' },
  { key: 'actual_result', label: 'Actual result', placeholder: 'What happens instead?' },
]

function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[104px_minmax(0,1fr)] items-center gap-2">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm">{children}</dd>
    </div>
  )
}

function isTypingTarget(target: EventTarget | null) {
  return Boolean((target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"], [role="listbox"]'))
}

/** Full-page issue view: breadcrumb + previous/next bar, content on the left, properties on the right. */
export function IssueView({ issue }: { issue: IssueListItem }) {
  const userId = useUserId()
  const navigate = useNavigate()
  const location = useLocation()
  const { organization, role, projects } = useWorkspace()
  const project = projects.find((p) => p.id === issue.project_id) ?? null
  const { data: members = [], map: memberMap } = useMemberMap(organization.id)
  const { data: projectMembers = [] } = useProjectMembers(project?.members_only ? project.id : null)
  const { data: labels = [] } = useLabels(issue.project_id)
  const { data: stages = [] } = useStages(issue.project_id)
  const { data: transitions = [] } = useTransitions(issue.project_id)
  const { data: comments = [] } = useComments(issue.id)
  const update = useUpdateIssue()
  const setLabels = useSetIssueLabels()
  const archive = useArchiveIssue()
  useIssueRealtime(issue.id)

  const nav = readIssueNav(location.state)
  const position = neighbours(nav, issue.issue_key)
  const from = nav?.from ?? { label: 'Issues', to: '/issues' }
  const go = (key: string | null) => key && navigate(`/issues/${key}`, { state: location.state, replace: true })

  // J / K (or ↓ / ↑ with Alt) step through the list the issue was opened from; Esc returns to it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || isTypingTarget(e.target)) return
      const down = e.key === 'j' || (e.altKey && e.key === 'ArrowDown')
      const up = e.key === 'k' || (e.altKey && e.key === 'ArrowUp')
      if (down && position?.next) { e.preventDefault(); go(position.next) }
      else if (up && position?.prev) { e.preventDefault(); go(position.prev) }
      else if (e.key === 'Escape' && !e.altKey) navigate(from.to)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const editable = canEditIssue(role, issue, userId)
  const labelMap = new Map(labels.map((l) => [l.id, l]))
  const reporter = issue.reporter_id ? memberMap.get(issue.reporter_id)?.profile : null
  const verifier = issue.verified_by ? memberMap.get(issue.verified_by)?.profile : null
  const assignable = assignableMembers(members, project, projectMembers)

  const patch = async (values: IssuePatch, message = 'Issue updated') => {
    try {
      await update.mutateAsync({ issueId: issue.id, patch: values })
      toast.success(message)
      return true
    } catch (error) {
      toast.error(toUserMessage(error))
      return false
    }
  }
  const saveText = (field: keyof IssuePatch, label: string): Save => async (value) => {
    if (field === 'title' && value.trim().length < 3) { toast.error('Title must be at least 3 characters'); return false }
    if (field === 'description' && !value.trim()) { toast.error('Description is required'); return false }
    return patch({ [field]: value }, `${label} updated`)
  }

  // Optional sections stay hidden until they have content or the user adds one.
  const [revealed, setRevealed] = useState<OptionalSection[]>([])
  const optional = OPTIONAL_SECTIONS.filter((o) => issue[o.key].trim() || revealed.includes(o.key))
  const missing = editable ? OPTIONAL_SECTIONS.filter((o) => !optional.includes(o)) : []

  const copyLink = async () => {
    await navigator.clipboard.writeText(`${window.location.origin}/issues/${issue.issue_key}`)
    toast.success('Link copied')
  }

  return (
    <div className="-mx-4 -my-6 flex min-h-[calc(100svh-3.5rem)] flex-col bg-background lg:-mx-6">
      {/* Top bar: breadcrumb + list navigation */}
      <div className="sticky top-14 z-20 flex items-center gap-2 border-b bg-background/95 px-4 py-2 backdrop-blur lg:px-6">
        <nav aria-label="Issue breadcrumb" className="flex min-w-0 flex-1 items-center gap-1.5 text-sm">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.5">
            <span className="font-mono text-xs text-muted-foreground">{project?.key ?? issue.project_key}</span>
            <span className="max-w-[140px] truncate">{issue.project_name}</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <Link to={from.to} className="shrink-0 text-muted-foreground hover:text-foreground hover:underline">{from.label}</Link>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="shrink-0 font-mono text-xs text-muted-foreground">{issue.issue_key}</span>
          <span className="min-w-0 truncate font-medium">{issue.title}</span>
        </nav>
        <div className="flex shrink-0 items-center gap-1">
          {position && (
            <>
              <span className="mr-1 text-sm text-muted-foreground tabular-nums" aria-live="polite">{position.index + 1} / {position.total}</span>
              <Button variant="ghost" size="icon-sm" aria-label="Next issue (J)" title="Next issue (J)" disabled={!position.next} onClick={() => go(position.next)}><ArrowDown /></Button>
              <Button variant="ghost" size="icon-sm" aria-label="Previous issue (K)" title="Previous issue (K)" disabled={!position.prev} onClick={() => go(position.prev)}><ArrowUp /></Button>
              <span className="mx-1 h-5 w-px bg-border" aria-hidden />
            </>
          )}
          <Button variant="ghost" size="icon-sm" aria-label="Copy link" title="Copy link" onClick={copyLink}><Link2 /></Button>
          {canArchiveIssue(role, issue, userId) && (
            issue.archived_at ? (
              <Button variant="ghost" size="icon-sm" aria-label="Restore" title="Restore" onClick={() => archive.mutate({ issueId: issue.id, archived: false }, {
                onSuccess: () => toast.success('Issue restored'), onError: (e) => toast.error(toUserMessage(e)),
              })}><ArchiveRestore /></Button>
            ) : (
              <ConfirmDialog
                trigger={<Button variant="ghost" size="icon-sm" aria-label="Archive" title="Archive"><Archive /></Button>}
                title={`Archive ${issue.issue_key}?`}
                description="Archived issues are hidden from the board and lists, and cannot change stage. You can restore them later."
                confirmLabel="Archive"
                onConfirm={() => archive.mutateAsync({ issueId: issue.id, archived: true }).then(
                  () => { toast.success('Issue archived'); navigate(from.to) },
                  (e) => { toast.error(toUserMessage(e)) },
                )}
              />
            )
          )}
          <Button variant="ghost" size="icon-sm" aria-label="Close (Esc)" title="Close (Esc)" onClick={() => navigate(from.to)}><X /></Button>
        </div>
      </div>

      <div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Main content */}
        <main className="min-w-0 px-4 py-8 lg:px-12">
          <div className="mx-auto max-w-3xl">
            {issue.archived_at && (
              <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
                This issue was archived {formatDistanceToNow(new Date(issue.archived_at), { addSuffix: true })}. It is read-only until restored.
              </div>
            )}
            <EditableTitle value={issue.title} editable={editable} onSave={saveText('title', 'Title')} className="mb-4 text-2xl md:text-[1.75rem]" />
            <div className="grid gap-6">
              <EditableText label="Description" heading={false} value={issue.description} editable={editable} placeholder="Add a description…"
                onSave={saveText('description', 'Description')} />
              {optional.map((o) => (
                <EditableText key={o.key} label={o.label} value={issue[o.key]} editable={editable} placeholder={o.placeholder}
                  startEditing={!issue[o.key].trim()} onDismiss={() => setRevealed((prev) => prev.filter((k) => k !== o.key))}
                  onSave={saveText(o.key, o.label)} />
              ))}
              {missing.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="sm" className="-ml-2 h-7 w-fit text-muted-foreground"><Plus /> Add details</Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {missing.map((o) => (
                      <DropdownMenuItem key={o.key} onSelect={() => setRevealed((prev) => [...prev, o.key])}>{o.label}</DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <AttachmentsPanel plain issue={issue} role={role} userId={userId} members={memberMap} canUpload={!issue.archived_at} />
              <RelatedIssues issueId={issue.id} projectId={issue.project_id} canEdit={!issue.archived_at} />
              <section className="border-t pt-6">
                <Tabs defaultValue="comments">
                  <TabsList>
                    <TabsTrigger value="comments">Comments ({comments.length})</TabsTrigger>
                    <TabsTrigger value="activity">Activity</TabsTrigger>
                  </TabsList>
                  <TabsContent value="comments" className="pt-4">
                    <CommentsPanel issueId={issue.id} role={role} userId={userId} members={memberMap} canComment />
                  </TabsContent>
                  <TabsContent value="activity" className="pt-4">
                    <ActivityTimeline issueId={issue.id} members={memberMap} />
                  </TabsContent>
                </Tabs>
              </section>
            </div>
          </div>
        </main>

        {/* Properties sidebar */}
        <aside className="border-t bg-muted/20 px-4 py-6 lg:border-t-0 lg:border-l lg:px-5" aria-label="Properties">
          <div className="lg:sticky lg:top-[6.5rem]">
            <h2 className="mb-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Properties</h2>
            <dl className="grid gap-2.5">
              <Property label="Status">
                <TransitionMenu issue={issue} ctx={{ stages, transitions, role, userId, project }} />
              </Property>
              <Property label="Priority">
                {editable ? (
                  <Select value={issue.priority} onValueChange={(v) => void patch({ priority: v as Priority }, 'Priority updated')}>
                    <SelectTrigger className="h-8 w-full" aria-label="Priority"><SelectValue /></SelectTrigger>
                    <SelectContent>{PRIORITIES.map((p) => <SelectItem key={p} value={p}><PriorityBadge priority={p} /></SelectItem>)}</SelectContent>
                  </Select>
                ) : <PriorityBadge priority={issue.priority} />}
              </Property>
              <Property label="Severity">
                {editable ? (
                  <Select value={issue.severity} onValueChange={(v) => void patch({ severity: v as Severity }, 'Severity updated')}>
                    <SelectTrigger className="h-8 w-full" aria-label="Severity"><SelectValue /></SelectTrigger>
                    <SelectContent>{SEVERITIES.map((s) => <SelectItem key={s} value={s}><SeverityIndicator severity={s} /></SelectItem>)}</SelectContent>
                  </Select>
                ) : <SeverityIndicator severity={issue.severity} />}
              </Property>
              <Property label="Assignee">
                {editable ? (
                  <AssigneeSelect members={assignable} value={issue.assignee_id} className="h-8"
                    onChange={(v) => void patch({ assignee_id: v }, v ? 'Assignee updated' : 'Issue unassigned')} />
                ) : (
                  <UserLabel profile={issue.assignee_id ? memberMap.get(issue.assignee_id)?.profile : null} />
                )}
              </Property>
              <Property label="Labels">
                {editable ? (
                  <MultiSelect className="h-8 w-full" placeholder="Add labels" label="Labels" value={issue.label_ids}
                    options={labels.map((l) => ({ value: l.id, label: l.name }))}
                    onChange={(ids) => setLabels.mutate({ issueId: issue.id, labelIds: ids }, { onError: (e) => toast.error(toUserMessage(e)) })} />
                ) : issue.label_ids.length === 0 ? <span className="text-muted-foreground">None</span> : null}
              </Property>
              {issue.label_ids.length > 0 && (
                <div className="flex flex-wrap gap-1 pl-[112px]">
                  {issue.label_ids.map((id) => labelMap.get(id)).filter(Boolean).map((l) => <LabelChip key={l!.id} label={l!} />)}
                </div>
              )}
              <Property label="Due date">
                {editable ? (
                  <Input type="date" aria-label="Due date" className="h-8" value={issue.due_date ?? ''}
                    onChange={(e) => void patch({ due_date: e.target.value || null }, e.target.value ? 'Due date updated' : 'Due date cleared')} />
                ) : issue.due_date ? format(new Date(`${issue.due_date}T00:00:00`), 'PP') : <span className="text-muted-foreground">—</span>}
              </Property>
            </dl>

            <h2 className="mt-6 mb-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Environment</h2>
            <dl className="grid gap-2.5">
              <Property label="Environment">
                <InlineInput value={issue.environment} editable={editable} label="Environment" placeholder="Browser / OS / env"
                  onSave={saveText('environment', 'Environment')} />
              </Property>
              <Property label="Found in">
                <InlineInput value={issue.found_in_version} editable={editable} label="Found in version" placeholder="e.g. 2.4.1"
                  onSave={saveText('found_in_version', 'Version')} />
              </Property>
              <Property label="Fixed in">
                <InlineInput value={issue.fixed_in_version} editable={editable} label="Fixed in version" placeholder="—"
                  onSave={saveText('fixed_in_version', 'Fixed version')} />
              </Property>
            </dl>

            <h2 className="mt-6 mb-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Details</h2>
            <dl className="grid gap-2.5">
              <Property label="Reporter"><UserLabel profile={reporter} fallback="Former member" /></Property>
              {issue.verified_at && (
                <Property label="QA verified">
                  <span className="grid gap-0.5">
                    <UserLabel profile={verifier} fallback="Former member" />
                    <span className="text-xs text-muted-foreground">{format(new Date(issue.verified_at), 'PPp')}</span>
                  </span>
                </Property>
              )}
              <Property label="Created">{format(new Date(issue.created_at), 'PP p')}</Property>
              <Property label="Updated">{formatDistanceToNow(new Date(issue.updated_at), { addSuffix: true })}</Property>
            </dl>
          </div>
        </aside>
      </div>
    </div>
  )
}
