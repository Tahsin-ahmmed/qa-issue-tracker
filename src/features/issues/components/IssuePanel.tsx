import { SearchX } from 'lucide-react'
import { EmptyState, ErrorState } from '@/components/common/States'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { useIssueByKey } from '../api'
import { IssueView } from './IssueView'

/** Slide-over issue view (used by the board). Everything is editable in place. */
export function IssuePanel({ issueKey, onClose }: { issueKey: string | null; onClose: () => void }) {
  return (
    <Sheet open={Boolean(issueKey)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" showCloseButton={false} className="w-full gap-0 p-0 sm:max-w-2xl">
        <SheetTitle className="sr-only">{issueKey ?? 'Issue'}</SheetTitle>
        <SheetDescription className="sr-only">Issue details. Click any field to edit it.</SheetDescription>
        {issueKey && <PanelBody issueKey={issueKey} onClose={onClose} />}
      </SheetContent>
    </Sheet>
  )
}

function PanelBody({ issueKey, onClose }: { issueKey: string; onClose: () => void }) {
  const { organization } = useWorkspace()
  const query = useIssueByKey(organization.id, issueKey)
  if (query.isLoading) {
    return <div className="grid gap-4 p-5"><Skeleton className="h-6 w-32" /><Skeleton className="h-8 w-3/4" /><Skeleton className="h-64" /></div>
  }
  if (query.isError) return <ErrorState className="m-5" error={query.error} onRetry={() => query.refetch()} />
  if (!query.data) {
    return <EmptyState className="m-5" icon={SearchX} title="Issue not found" description={`${issueKey} doesn't exist or you don't have access to it.`} />
  }
  return <IssueView issue={query.data} variant="panel" onClose={onClose} />
}
