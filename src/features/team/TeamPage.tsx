import { startOfDay, subDays } from 'date-fns'
import { CheckCircle2, ListTodo, UserPlus, Users, XCircle } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState, ErrorState, TableSkeleton } from '@/components/common/States'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useDashboardStats } from '@/features/dashboard/api'
import { displayName } from '@/features/issues/format'
import { useOrgMembers } from '@/features/organizations/api'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { canManageMembers, ROLE_LABELS } from '@/lib/permissions'
import { InviteMemberDialog } from './InviteMemberDialog'

export function TeamPage() {
  const { organization, role } = useWorkspace()
  const members = useOrgMembers(organization.id)
  const [inviting, setInviting] = useState(false)
  // Workload across all projects, last 90 days of QA activity.
  // Day precision keeps the query key stable across renders.
  const [from] = useState(() => startOfDay(subDays(new Date(), 89)).toISOString())
  const stats = useDashboardStats({ orgId: organization.id, projectId: null, from: null, to: null, assigneeId: null })
  const qa = useDashboardStats({ orgId: organization.id, projectId: null, from, to: null, assigneeId: null })
  const openBy = new Map((stats.data?.by_assignee ?? []).map((a) => [a.assignee_id, a.count]))
  const qaBy = new Map((qa.data?.qa_activity ?? []).map((a) => [a.actor_id, a]))

  return (
    <div className="grid gap-4">
      <PageHeader title="Team" description={`${members.data?.length ?? 0} members in ${organization.name}. Open workload is counted across all projects you can access.`}
        actions={canManageMembers(role) && <Button onClick={() => setInviting(true)}><UserPlus /> Invite member</Button>} />
      <Card className="gap-0 overflow-hidden py-0">
        {members.isLoading ? <TableSkeleton rows={4} /> : members.isError ? (
          <ErrorState className="m-4" error={members.error} onRetry={() => members.refetch()} />
        ) : !members.data?.length ? (
          <EmptyState className="m-4 border-0" icon={Users} title="No members" />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead className="pl-4">Member</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead className="text-right">Open assigned</TableHead>
                  <TableHead className="text-right">QA verdicts (90 days)</TableHead>
                  <TableHead className="pr-4 text-right">Issues</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.data.map((m) => {
                  const verdicts = qaBy.get(m.user_id)
                  return (
                    <TableRow key={m.user_id}>
                      <TableCell className="pl-4">
                        <div className="flex items-center gap-3">
                          <UserAvatar profile={m.profile} />
                          <div className="min-w-0">
                            <p className="truncate font-medium">{displayName(m.profile)}</p>
                            <p className="truncate text-xs text-muted-foreground">{m.profile.email}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell><Badge variant={m.role === 'admin' ? 'default' : 'secondary'}>{ROLE_LABELS[m.role]}</Badge></TableCell>
                      <TableCell className="text-right tabular-nums">{openBy.get(m.user_id) ?? 0}</TableCell>
                      <TableCell className="text-right text-sm">
                        {verdicts ? (
                          <span className="inline-flex gap-3 tabular-nums">
                            <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="size-3.5" aria-hidden />{verdicts.passed}<span className="sr-only">passed</span></span>
                            <span className="inline-flex items-center gap-1 text-red-700"><XCircle className="size-3.5" aria-hidden />{verdicts.failed}<span className="sr-only">failed</span></span>
                          </span>
                        ) : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="pr-4 text-right">
                        <Button variant="ghost" size="sm" asChild>
                          <Link to={`/issues?project=all&assignee=${m.user_id}`}><ListTodo /> View assigned</Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
      <InviteMemberDialog orgId={organization.id} open={inviting} onOpenChange={setInviting} />
    </div>
  )
}
