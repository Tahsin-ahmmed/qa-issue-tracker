import { formatDistanceToNow } from 'date-fns'
import { Mail, Trash2, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { PageHeader } from '@/components/common/PageHeader'
import { ErrorState, NoAccess, TableSkeleton } from '@/components/common/States'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useUserId } from '@/features/auth/AuthProvider'
import { displayName } from '@/features/issues/format'
import { useOrgMembers } from '@/features/organizations/api'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { toUserMessage } from '@/lib/errors'
import { canManageMembers, ROLE_LABELS } from '@/lib/permissions'
import type { OrgRole } from '@/types/domain'
import { useInvitations, useTeamMutations } from './api'
import { InviteMemberDialog } from './InviteMemberDialog'

const ROLES: OrgRole[] = ['admin', 'qa', 'developer']

export function MemberManagementPage() {
  const userId = useUserId()
  const { organization, role } = useWorkspace()
  const admin = canManageMembers(role)
  const members = useOrgMembers(organization.id)
  const invitations = useInvitations(organization.id, admin)
  const { changeRole, removeMember, revokeInvitation } = useTeamMutations(organization.id)
  const [inviting, setInviting] = useState(false)

  if (!admin) return <NoAccess message="Only admins can manage members." />
  const adminCount = (members.data ?? []).filter((m) => m.role === 'admin').length
  const run = async (p: Promise<unknown>, msg: string) => {
    try {
      await p
      toast.success(msg)
    } catch (error) {
      toast.error(toUserMessage(error))
    }
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <PageHeader title="Member management" description="Invite people, assign roles and remove access. Every organization keeps at least one admin."
        actions={<Button onClick={() => setInviting(true)}><UserPlus /> Invite member</Button>} />

      <Card className="gap-0 overflow-hidden py-0">
        {members.isLoading ? <TableSkeleton rows={4} columns={3} /> : members.isError ? (
          <ErrorState className="m-4" error={members.error} onRetry={() => members.refetch()} />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead className="pl-4">Member</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead className="w-48">Role</TableHead>
                  <TableHead className="w-16 pr-4"><span className="sr-only">Actions</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(members.data ?? []).map((m) => {
                  const lastAdmin = m.role === 'admin' && adminCount <= 1
                  const self = m.user_id === userId
                  return (
                    <TableRow key={m.user_id}>
                      <TableCell className="pl-4">
                        <div className="flex items-center gap-3">
                          <UserAvatar profile={m.profile} />
                          <div className="min-w-0">
                            <p className="truncate font-medium">{displayName(m.profile)} {self && <span className="text-xs text-muted-foreground">(you)</span>}</p>
                            <p className="truncate text-xs text-muted-foreground">{m.profile.email}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{formatDistanceToNow(new Date(m.created_at), { addSuffix: true })}</TableCell>
                      <TableCell>
                        <Select value={m.role} disabled={lastAdmin || changeRole.isPending}
                          onValueChange={(r) => run(changeRole.mutateAsync({ userId: m.user_id, role: r as OrgRole }), `${displayName(m.profile)} is now ${ROLE_LABELS[r as OrgRole]}`)}>
                          <SelectTrigger className="w-full" aria-label={`Role for ${displayName(m.profile)}`}><SelectValue /></SelectTrigger>
                          <SelectContent>{ROLES.map((r) => <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>)}</SelectContent>
                        </Select>
                        {lastAdmin && <p className="mt-1 text-[11px] text-muted-foreground">Last admin</p>}
                      </TableCell>
                      <TableCell className="pr-4">
                        <ConfirmDialog
                          trigger={<Button variant="ghost" size="icon-sm" disabled={lastAdmin} aria-label={`Remove ${displayName(m.profile)}`}><Trash2 /></Button>}
                          title={self ? 'Leave this organization?' : `Remove ${displayName(m.profile)}?`}
                          description="They lose access to all projects in this organization immediately. Their open issues become unassigned. History is kept."
                          confirmLabel={self ? 'Leave' : 'Remove'} destructive
                          onConfirm={() => run(removeMember.mutateAsync(m.user_id), self ? 'You left the organization' : 'Member removed').then(() => {
                            if (self) window.location.assign('/')
                          })}
                        />
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Pending invitations</CardTitle>
          <CardDescription>Invited people join automatically once they confirm their email address.</CardDescription>
        </CardHeader>
        <CardContent>
          {invitations.isLoading ? <TableSkeleton rows={2} columns={3} /> : !invitations.data?.length ? (
            <p className="text-sm text-muted-foreground">No pending invitations.</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {invitations.data.map((inv) => (
                <li key={inv.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <Mail className="size-4 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{inv.email}</span>
                  <Badge variant="secondary">{ROLE_LABELS[inv.role]}</Badge>
                  <span className="hidden text-xs text-muted-foreground sm:inline">{formatDistanceToNow(new Date(inv.created_at), { addSuffix: true })}</span>
                  <ConfirmDialog
                    trigger={<Button variant="ghost" size="icon-sm" aria-label={`Revoke invitation for ${inv.email}`}><Trash2 /></Button>}
                    title="Revoke invitation?" confirmLabel="Revoke" destructive
                    onConfirm={() => run(revokeInvitation.mutateAsync(inv.id), 'Invitation revoked')}
                  />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <InviteMemberDialog orgId={organization.id} open={inviting} onOpenChange={setInviting} />
    </div>
  )
}
