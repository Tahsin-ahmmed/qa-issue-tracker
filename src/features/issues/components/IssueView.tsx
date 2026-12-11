import { format, formatDistanceToNow } from 'date-fns'
import { Archive, ArchiveRestore, ArrowLeft, Copy, Maximize2, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { MultiSelect } from '@/components/common/MultiSelect'
import { UserLabel } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
import { useIssueRealtime } from '../realtime'
import { RelatedIssues } from './RelatedIssues'

type Save = (value: string) => Promise<boolean>

/** Click-to-edit text block (multi-line). Ctrl+Enter saves, Esc cancels. */
function EditableText({ label, value, editable, placeholder, onSave, heading = true }: {
  label: string
  value: string
  editable: boolean
  placeholder: string
  onSave: Save
  heading?: boolean
}) {
  const [editing, setEditing] = useState(false)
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

function Property({ label, children, inline }: { label: string; children: ReactNode; inline?: boolean }) {
  return (
    <div className={cn(inline ? 'grid grid-cols-[120px_minmax(0,1fr)] items-center gap-3' : 'grid gap-1')}>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm">{children}</dd>
    </div>
  )
}

export function IssueView({ issue, variant, onClose }: {
  issue: IssueListItem
  variant: 'page' | 'panel'
  onClose?: () => void
}) {
  const userId = useUserId()
  const navigate = useNavigate()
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

  const panel = variant === 'panel'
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

  const copyLink = async () => {
    await navigator.clipboard.writeText(`${window.location.origin}/issues/${issue.issue_key}`)
    toast.success('Link copied')
  }

  const archiveButton = canArchiveIssue(role, issue, userId) && (
    issue.archived_at ? (
      <Button variant="outline" size="sm" onClick={() => archive.mutate({ issueId: issue.id, archived: false }, {
        onSuccess: () => toast.success('Issue restored'), onError: (e) => toast.error(toUserMessage(e)),
      })}><ArchiveRestore /> Restore</Button>
    ) : (
      <ConfirmDialog
        trigger={panel
          ? <Button variant="ghost" size="icon-sm" aria-label="Archive" title="Archive"><Archive /></Button>
          : <Button variant="outline" size="sm"><Archive /> Archive</Button>}
        title={`Archive ${issue.issue_key}?`}
        description="Archived issues are hidden from the board and lists, and cannot change stage. You can restore them later."
        confirmLabel="Archive"
        onConfirm={() => archive.mutateAsync({ issueId: issue.id, archived: true }).then(
          () => { toast.success('Issue archived'); onClose?.() },
          (e) => { toast.error(toUserMessage(e)) },
        )}
      />
    )
  )

  const properties = (
    <dl className={cn('grid', panel ? 'gap-3' : 'gap-4')}>
      <Property inline={panel} label="Status">
        <TransitionMenu issue={issue} ctx={{ stages, transitions, role, userId, project }} />
      </Property>
      <Property inline={panel} label="Assignee">
        {editable ? (
          <AssigneeSelect members={assignable} value={issue.assignee_id} className={panel ? 'h-8' : undefined}
            onChange={(v) => void patch({ assignee_id: v }, v ? 'Assignee updated' : 'Issue unassigned')} />
        ) : (
          <UserLabel profile={issue.assignee_id ? memberMap.get(issue.assignee_id)?.profile : null} />
        )}
      </Property>
      <Property inline={panel} label="Priority">
        {editable ? (
          <Select value={issue.priority} onValueChange={(v) => void patch({ priority: v as Priority }, 'Priority updated')}>
            <SelectTrigger className={cn('w-full', panel && 'h-8')} aria-label="Priority"><SelectValue /></SelectTrigger>
            <SelectContent>{PRIORITIES.map((p) => <SelectItem key={p} value={p}><PriorityBadge priority={p} /></SelectItem>)}</SelectContent>
          </Select>
        ) : <PriorityBadge priority={issue.priority} />}
      </Property>
      <Property inline={panel} label="Severity">
        {editable ? (
          <Select value={issue.severity} onValueChange={(v) => void patch({ severity: v as Severity }, 'Severity updated')}>
            <SelectTrigger className={cn('w-full', panel && 'h-8')} aria-label="Severity"><SelectValue /></SelectTrigger>
            <SelectContent>{SEVERITIES.map((s) => <SelectItem key={s} value={s}><SeverityIndicator severity={s} /></SelectItem>)}</SelectContent>
          </Select>
        ) : <SeverityIndicator severity={issue.severity} />}
      </Property>
      <Property inline={panel} label="Labels">
        {editable ? (
          <MultiSelect className={cn('w-full', panel && 'h-8')} placeholder="No labels" label="Labels" value={issue.label_ids}
            options={labels.map((l) => ({ value: l.id, label: l.name }))}
            onChange={(ids) => setLabels.mutate({ issueId: issue.id, labelIds: ids }, { onError: (e) => toast.error(toUserMessage(e)) })} />
        ) : issue.label_ids.length === 0 ? <span className="text-muted-foreground">None</span> : null}
        {issue.label_ids.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {issue.label_ids.map((id) => labelMap.get(id)).filter(Boolean).map((l) => <LabelChip key={l!.id} label={l!} />)}
          </div>
        )}
      </Property>
      <Property inline={panel} label="Due date">
        {editable ? (
          <Input type="date" aria-label="Due date" className="h-8" value={issue.due_date ?? ''}
            onChange={(e) => void patch({ due_date: e.target.value || null }, e.target.value ? 'Due date updated' : 'Due date cleared')} />
        ) : issue.due_date ? format(new Date(`${issue.due_date}T00:00:00`), 'PP') : <span className="text-muted-foreground">—</span>}
      </Property>
      <Property inline={panel} label="Environment">
        <InlineInput value={issue.environment} editable={editable} label="Environment" placeholder="e.g. Chrome / Windows / staging"
          onSave={saveText('environment', 'Environment')} />
      </Property>
      <Property inline={panel} label="Found in version">
        <InlineInput value={issue.found_in_version} editable={editable} label="Found in version" placeholder="e.g. 2.4.1"
          onSave={saveText('found_in_version', 'Version')} />
      </Property>
      <Property inline={panel} label="Fixed in version">
        <InlineInput value={issue.fixed_in_version} editable={editable} label="Fixed in version" placeholder="—"
          onSave={saveText('fixed_in_version', 'Fixed version')} />
      </Property>
      <Property inline={panel} label="Reporter"><UserLabel profile={reporter} fallback="Former member" /></Property>
      {issue.verified_at && (
        <Property inline={panel} label="QA verified">
          <UserLabel profile={verifier} fallback="Former member" />
          <span className="mt-1 block text-xs text-muted-foreground">{format(new Date(issue.verified_at), 'PPp')}</span>
        </Property>
      )}
      <Property inline={panel} label="Created">{format(new Date(issue.created_at), 'PPp')}</Property>
      <Property inline={panel} label="Updated">{formatDistanceToNow(new Date(issue.updated_at), { addSuffix: true })}</Property>
    </dl>
  )

  const content = (
    <div className="grid gap-5">
      <EditableText label="Description" value={issue.description} editable={editable} placeholder="Add a description…"
        onSave={saveText('description', 'Description')} />
      <EditableText label="Steps to reproduce" value={issue.steps_to_reproduce} editable={editable} placeholder="Add steps to reproduce…"
        onSave={saveText('steps_to_reproduce', 'Steps')} />
      <div className={cn('grid gap-5', !panel && 'md:grid-cols-2')}>
        <EditableText label="Expected result" value={issue.expected_result} editable={editable} placeholder="Add the expected result…"
          onSave={saveText('expected_result', 'Expected result')} />
        <EditableText label="Actual result" value={issue.actual_result} editable={editable} placeholder="Add the actual result…"
          onSave={saveText('actual_result', 'Actual result')} />
      </div>
    </div>
  )

  const discussion = (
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
  )

  const archivedBanner = issue.archived_at && (
    <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
      This issue was archived {formatDistanceToNow(new Date(issue.archived_at), { addSuffix: true })}. It is read-only until restored.
    </div>
  )

  if (panel) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex items-center gap-2 border-b px-5 py-3">
          <span className="font-mono text-sm text-muted-foreground">{issue.issue_key}</span>
          <span className="truncate text-sm text-muted-foreground">· {issue.project_name}</span>
          <div className="ml-auto flex items-center gap-1">
            <Button variant="ghost" size="icon-sm" aria-label="Copy link" title="Copy link" onClick={copyLink}><Copy /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Open full page" title="Open full page" asChild>
              <Link to={`/issues/${issue.issue_key}`}><Maximize2 /></Link>
            </Button>
            {archiveButton}
            <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}><X /></Button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {archivedBanner}
          <EditableTitle value={issue.title} editable={editable} onSave={saveText('title', 'Title')} className="mb-4 text-xl" />
          <div className="mb-6 rounded-lg border p-4">{properties}</div>
          <div className="mb-6">{content}</div>
          <div className="mb-6"><AttachmentsPanel issue={issue} role={role} userId={userId} members={memberMap} canUpload={!issue.archived_at} /></div>
          <div className="mb-6"><RelatedIssues issueId={issue.id} projectId={issue.project_id} canEdit={!issue.archived_at} /></div>
          {discussion}
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/issues'))}>
          <ArrowLeft /> Back
        </Button>
        <span className="font-mono text-sm text-muted-foreground">{issue.issue_key}</span>
        <span className="text-sm text-muted-foreground">· {issue.project_name}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={copyLink}><Copy /> Copy link</Button>
          {archiveButton}
        </div>
      </div>
      {archivedBanner}
      <EditableTitle value={issue.title} editable={editable} onSave={saveText('title', 'Title')} className="mb-6 text-2xl" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid min-w-0 content-start gap-6">
          <Card><CardContent>{content}</CardContent></Card>
          <AttachmentsPanel issue={issue} role={role} userId={userId} members={memberMap} canUpload={!issue.archived_at} />
          <RelatedIssues issueId={issue.id} projectId={issue.project_id} canEdit={!issue.archived_at} />
          <Card><CardContent>{discussion}</CardContent></Card>
        </div>
        <aside className="grid content-start gap-4">
          <Card>
            <CardHeader><CardTitle className="text-sm">Details</CardTitle></CardHeader>
            <CardContent>{properties}</CardContent>
          </Card>
        </aside>
      </div>
    </div>
  )
}
