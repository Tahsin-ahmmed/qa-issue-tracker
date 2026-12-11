import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AppError, unwrap } from '@/lib/errors'
import { qk } from '@/lib/query-keys'
import { supabase } from '@/lib/supabase'
import type { Invitation, OrgRole } from '@/types/domain'

export function useInvitations(orgId: string, enabled: boolean) {
  return useQuery({
    queryKey: qk.invitations(orgId),
    enabled,
    queryFn: async (): Promise<Invitation[]> =>
      unwrap(
        await supabase.from('invitations').select('*').eq('organization_id', orgId).is('accepted_at', null).order('created_at', { ascending: false }),
      ) as Invitation[],
  })
}

export type InviteResult =
  | { status: 'added' | 'already_member' }
  | { status: 'invited'; emailSent: boolean; emailError?: string }

/**
 * 1. invite_member RPC (admin check, adds existing users, records invitations).
 * 2. For brand-new emails, the invite-member Edge Function sends the Supabase
 *    Auth invitation using the service role key, which never reaches the browser.
 */
export function useInviteMember(orgId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ email, role }: { email: string; role: OrgRole }): Promise<InviteResult> => {
      const result = unwrap(await supabase.rpc('invite_member', { p_org: orgId, p_email: email, p_role: role })) as { status: string }
      if (result.status !== 'invited') return { status: result.status as 'added' | 'already_member' }
      const { error } = await supabase.functions.invoke('invite-member', {
        body: { organization_id: orgId, email, redirect_to: `${window.location.origin}/set-password?mode=invite` },
      })
      return error ? { status: 'invited', emailSent: false, emailError: error.message } : { status: 'invited', emailSent: true }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.members(orgId) })
      queryClient.invalidateQueries({ queryKey: qk.invitations(orgId) })
    },
  })
}

export function useTeamMutations(orgId: string) {
  const queryClient = useQueryClient()
  const onSuccess = () => {
    queryClient.invalidateQueries({ queryKey: qk.members(orgId) })
    queryClient.invalidateQueries({ queryKey: qk.invitations(orgId) })
    queryClient.invalidateQueries({ queryKey: ['orgs', 'mine'] })
  }
  const changeRole = useMutation({
    onSuccess,
    mutationFn: async ({ userId, role }: { userId: string; role: OrgRole }) => {
      unwrap(await supabase.rpc('update_member_role', { p_org: orgId, p_user: userId, p_role: role }))
    },
  })
  const removeMember = useMutation({
    onSuccess,
    mutationFn: async (userId: string) => {
      unwrap(await supabase.rpc('remove_member', { p_org: orgId, p_user: userId }))
    },
  })
  const revokeInvitation = useMutation({
    onSuccess,
    mutationFn: async (id: string) => {
      const rows = unwrap(await supabase.from('invitations').delete().eq('id', id).select('id'))
      if (!rows?.length) throw new AppError('Only admins can revoke invitations.')
    },
  })
  return { changeRole, removeMember, revokeInvitation }
}
