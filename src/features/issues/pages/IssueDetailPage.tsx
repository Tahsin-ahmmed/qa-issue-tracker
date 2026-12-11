import { useQueryClient } from '@tanstack/react-query'
import { format, formatDistanceToNow } from 'date-fns'
import { Archive, ArchiveRestore, ArrowLeft, Copy, Pencil, SearchX } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { MultiSelect } from '@/components/common/MultiSelect'
import { EmptyState, ErrorState } from '@/components/common/States'
import { UserLabel } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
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
import { qk } from '@/lib/query-keys'
import { canArchiveIssue, canEditIssue } from '@/lib/permissions'
import { supabase } from '@/lib/supabase'
import type { IssueListItem, Priority, Severity } from '@/types/domain'
import { useArchiveIssue, useIssueByKey, useSetIssueLabels, useUpdateIssue, type IssuePatch } from '../api'
import { ActivityTimeline } from '../components/ActivityTimeline'
import { AssigneeSelect, assignableMembers } from '../components/AssigneeSelect'
import { LabelChip, PriorityBadge, SeverityIndicator } from '../components/Badges'
import { RelatedIssues } from '../components/RelatedIssues'
import { PRIORITIES, SEVERITIES } from '../constants'

/** Live updates for one issue: comments and field/stage changes by others. */
function useIssueRealtime(issueId: string | undefined) {
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!issueId) return
    const refresh = () => {
      queryClient.invalidateQueries({ queryKey: qk.issues() })
      queryClient.invalidateQueries({ queryKey: qk.history(issueId) })
    }
    const channel = supabase
      .channel(`issue:${issueId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'comments', filter: `issue_id=eq.${issueId}` }, () => {
        queryClient.invalidateQueries({ queryKey: qk.comments(issueId) })
        queryClient.invalidateQueries({ queryKey: qk.history(issueId) })
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'issues', filter: `id=eq.${issueId}` }, refresh)
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [issueId, queryClient])
}

function Section({ title, children }: { title: string; children: string }) {
  if (!children.trim()) return null
  return (
    <section>
      <h3 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      <p className="text-sm break-words whitespace-pre-wrap">{children}</p>
    </section>
  )
}

function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm">{children}</dd>
    </div>
  )
}

export function IssueDetailPage() {
  const { issueKey = '' } = useParams()
  const { organization } = useWorkspace()
  const query = useIssueByKey(organization.id, issueKey)
  useIssueRealtime(query.data?.id)

  if (query.isLoading) {
    return (
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-48" /><Skeleton className="h-40" /></div>
        <Skeleton className="h-96" />
      </div>
    )
  }
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />
  if (!query.data) {
    return (
      <EmptyState icon={SearchX} title="Issue not found"
        description={`${issueKey} doesn't exist in ${organization.name}, or you don't have access to it.`}
        action={<Button asChild variant="outline"><Link to="/issues">Back to issues</Link></Button>} />
    )
  }
  return <IssueDetail issue={query.data} />
}

function IssueDetail({ issue }: { issue: IssueListItem }) {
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

  const editable = canEditIssue(role, issue, userId)
  const labelMap = new Map(labels.map((l) => [l.id, l]))
  const reporter = issue.reporter_id ? memberMap.get(issue.reporter_id)?.profile : null
  const verifier = issue.verified_by ? memberMap.get(issue.verified_by)?.profile : null
  const assignable = assignableMembers(members, project, projectMembers)

  const patch = async (values: IssuePatch, message = 'Issue updated') => {
    try {
      await update.mutateAsync({ issueId: issue.id, patch: values })
      toast.success(message)
    } catch (error) {
      toast.error(toUserMessage(error))
    }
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
          <Button variant="outline" size="sm" onClick={async () => {
            await navigator.clipboard.writeText(window.location.href)
            toast.success('Link copied')
          }}><Copy /> Copy link</Button>
          {editable && (
            <Button variant="outline" size="sm" asChild>
              <Link to={`/issues/${issue.issue_key}/edit`}><Pencil /> Edit</Link>
            </Button>
          )}
          {canArchiveIssue(role, issue, userId) && (
            issue.archived_at ? (
              <Button variant="outline" size="sm" onClick={() => archive.mutate({ issueId: issue.id, archived: false }, {
                onSuccess: () => toast.success('Issue restored'), onError: (e) => toast.error(toUserMessage(e)),
              })}><ArchiveRestore /> Restore</Button>
            ) : (
              <ConfirmDialog
                trigger={<Button variant="outline" size="sm"><Archive /> Archive</Button>}
                title={`Archive ${issue.issue_key}?`}
                description="Archived issues are hidden from the board and lists, and cannot change stage. You can restore them later."
                confirmLabel="Archive"
                onConfirm={() => archive.mutateAsync({ issueId: issue.id, archived: true }).then(
                  () => { toast.success('Issue archived') },
                  (e) => { toast.error(toUserMessage(e)) },
                )}
              />
            )
          )}
        </div>
      </div>

      {issue.archived_at && (
        <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          This issue was archived {formatDistanceToNow(new Date(issue.archived_at), { addSuffix: true })}. It is read-only until restored.
        </div>
      )}

      <h2 className="mb-6 text-2xl font-semibold tracking-tight break-words">{issue.title}</h2>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid min-w-0 content-start gap-6">
          <Card>
            <CardContent className="grid gap-5">
              <Section title="Description">{issue.description}</Section>
              <Section title="Steps to reproduce">{issue.steps_to_reproduce}</Section>
              <div className="grid gap-5 md:grid-cols-2">
                <Section title="Expected result">{issue.expected_result}</Section>
                <Section title="Actual result">{issue.actual_result}</Section>
              </div>
            </CardContent>
          </Card>

          <AttachmentsPanel issue={issue} role={role} userId={userId} members={memberMap} canUpload={!issue.archived_at} />
          <RelatedIssues issueId={issue.id} projectId={issue.project_id} canEdit={!issue.archived_at} />

          <Card>
            <CardContent>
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
            </CardContent>
          </Card>
        </div>

        <aside className="grid content-start gap-4">
          <Card>
            <CardHeader><CardTitle className="text-sm">Status</CardTitle></CardHeader>
            <CardContent>
              <TransitionMenu issue={issue} ctx={{ stages, transitions, role, userId, project }} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-sm">Details</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid gap-4">
                <Property label="Assignee">
                  {editable ? (
                    <AssigneeSelect members={assignable} value={issue.assignee_id}
                      onChange={(v) => patch({ assignee_id: v }, v ? 'Assignee updated' : 'Issue unassigned')} />
                  ) : (
                    <UserLabel profile={issue.assignee_id ? memberMap.get(issue.assignee_id)?.profile : null} />
                  )}
                </Property>
                <Property label="Priority">
                  {editable ? (
                    <Select value={issue.priority} onValueChange={(v) => patch({ priority: v as Priority }, 'Priority updated')}>
                      <SelectTrigger className="w-full" aria-label="Priority"><SelectValue /></SelectTrigger>
                      <SelectContent>{PRIORITIES.map((p) => <SelectItem key={p} value={p}><PriorityBadge priority={p} /></SelectItem>)}</SelectContent>
                    </Select>
                  ) : <PriorityBadge priority={issue.priority} />}
                </Property>
                <Property label="Severity">
                  {editable ? (
                    <Select value={issue.severity} onValueChange={(v) => patch({ severity: v as Severity }, 'Severity updated')}>
                      <SelectTrigger className="w-full" aria-label="Severity"><SelectValue /></SelectTrigger>
                      <SelectContent>{SEVERITIES.map((s) => <SelectItem key={s} value={s}><SeverityIndicator severity={s} /></SelectItem>)}</SelectContent>
                    </Select>
                  ) : <SeverityIndicator severity={issue.severity} />}
                </Property>
                <Property label="Labels">
                  {editable ? (
                    <MultiSelect className="w-full" placeholder="No labels" label="Labels" value={issue.label_ids}
                      options={labels.map((l) => ({ value: l.id, label: l.name }))}
                      onChange={(ids) => setLabels.mutate({ issueId: issue.id, labelIds: ids }, { onError: (e) => toast.error(toUserMessage(e)) })} />
                  ) : null}
                  <div className="mt-2 flex flex-wrap gap-1">
                    {issue.label_ids.map((id) => labelMap.get(id)).filter(Boolean).map((l) => <LabelChip key={l!.id} label={l!} />)}
                    {!editable && issue.label_ids.length === 0 && <span className="text-muted-foreground">None</span>}
                  </div>
                </Property>
                <Property label="Reporter"><UserLabel profile={reporter} fallback="Former member" /></Property>
                <Property label="Environment">{issue.environment || <span className="text-muted-foreground">—</span>}</Property>
                <Property label="Found in version">{issue.found_in_version || <span className="text-muted-foreground">—</span>}</Property>
                <Property label="Fixed in version">{issue.fixed_in_version || <span className="text-muted-foreground">—</span>}</Property>
                <Property label="Due date">{issue.due_date ? format(new Date(`${issue.due_date}T00:00:00`), 'PP') : <span className="text-muted-foreground">—</span>}</Property>
                {issue.verified_at && (
                  <Property label="QA verified">
                    <UserLabel profile={verifier} fallback="Former member" />
                    <span className="mt-1 block text-xs text-muted-foreground">{format(new Date(issue.verified_at), 'PPp')}</span>
                  </Property>
                )}
                <Property label="Created">{format(new Date(issue.created_at), 'PPp')}</Property>
                <Property label="Updated">{formatDistanceToNow(new Date(issue.updated_at), { addSuffix: true })}</Property>
              </dl>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  )
}
