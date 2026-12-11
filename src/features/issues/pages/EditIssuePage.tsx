import { useQueryClient } from '@tanstack/react-query'
import { SearchX } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState, ErrorState, NoAccess } from '@/components/common/States'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useUserId } from '@/features/auth/AuthProvider'
import { useMemberMap } from '@/features/organizations/api'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { useProjectMembers } from '@/features/projects/api'
import { useLabels } from '@/features/projects/labels-api'
import { toUserMessage } from '@/lib/errors'
import { canEditIssue } from '@/lib/permissions'
import { qk } from '@/lib/query-keys'
import { useIssueByKey, useSetIssueLabels, useUpdateIssue, type IssuePatch } from '../api'
import { assignableMembers } from '../components/AssigneeSelect'
import { IssueForm } from '../components/IssueForm'

export function EditIssuePage() {
  const { issueKey = '' } = useParams()
  const userId = useUserId()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { organization, role, projects } = useWorkspace()
  const query = useIssueByKey(organization.id, issueKey)
  const issue = query.data
  const project = projects.find((p) => p.id === issue?.project_id) ?? null
  const { data: members = [] } = useMemberMap(organization.id)
  const { data: projectMembers = [] } = useProjectMembers(project?.members_only ? project.id : null)
  const { data: labels = [] } = useLabels(issue?.project_id)
  const update = useUpdateIssue()
  const setLabels = useSetIssueLabels()

  if (query.isLoading) return <Skeleton className="h-96" />
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />
  if (!issue) {
    return <EmptyState icon={SearchX} title="Issue not found" action={<Button asChild variant="outline"><Link to="/issues">Back to issues</Link></Button>} />
  }
  if (!canEditIssue(role, issue, userId)) return <NoAccess message="You can't edit this issue." />

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={`Edit ${issue.issue_key}`} description={issue.project_name} />
      <IssueForm
        showFixedIn
        members={assignableMembers(members, project, projectMembers)}
        labels={labels}
        submitLabel="Save changes"
        onCancel={() => navigate(`/issues/${issue.issue_key}`)}
        defaultValues={{
          title: issue.title,
          description: issue.description,
          steps_to_reproduce: issue.steps_to_reproduce,
          expected_result: issue.expected_result,
          actual_result: issue.actual_result,
          priority: issue.priority,
          severity: issue.severity,
          assignee_id: issue.assignee_id,
          label_ids: issue.label_ids,
          environment: issue.environment,
          found_in_version: issue.found_in_version,
          fixed_in_version: issue.fixed_in_version,
          due_date: issue.due_date,
        }}
        onSubmit={async ({ label_ids, ...values }) => {
          try {
            // Send only changed fields so the audit history stays precise.
            const changed: IssuePatch = {}
            for (const [k, v] of Object.entries(values) as [keyof IssuePatch, IssuePatch[keyof IssuePatch]][]) {
              if (issue[k] !== v) (changed as Record<string, unknown>)[k] = v
            }
            if (Object.keys(changed).length) await update.mutateAsync({ issueId: issue.id, patch: changed })
            const sameLabels = label_ids.length === issue.label_ids.length && label_ids.every((id) => issue.label_ids.includes(id))
            if (!sameLabels) await setLabels.mutateAsync({ issueId: issue.id, labelIds: label_ids })
            await queryClient.invalidateQueries({ queryKey: qk.issues() })
            toast.success('Issue updated')
            navigate(`/issues/${issue.issue_key}`)
          } catch (error) {
            toast.error(toUserMessage(error))
          }
        }}
      />
    </div>
  )
}
