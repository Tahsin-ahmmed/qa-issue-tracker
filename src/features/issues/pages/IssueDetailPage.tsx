import { SearchX } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { EmptyState, ErrorState } from '@/components/common/States'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { useIssueByKey } from '../api'
import { IssueView } from '../components/IssueView'

export function IssueDetailPage() {
  const { issueKey = '' } = useParams()
  const { organization } = useWorkspace()
  const query = useIssueByKey(organization.id, issueKey)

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
  return <IssueView key={query.data.id} issue={query.data} />
}
