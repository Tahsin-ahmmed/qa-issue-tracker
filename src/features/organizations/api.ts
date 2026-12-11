import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { unwrap } from '@/lib/errors'
import { qk } from '@/lib/query-keys'
import { supabase } from '@/lib/supabase'
import type { Member, Organization, OrgMembership, OrgRole, Profile } from '@/types/domain'

export function useMyOrganizations() {
  const { user } = useAuth()
  return useQuery({
    queryKey: qk.myOrgs(user?.id ?? 'anon'),
    enabled: Boolean(user),
    queryFn: async (): Promise<OrgMembership[]> => {
      // Claim invitations for this (confirmed) email before listing organizations.
      await supabase.rpc('accept_pending_invitations')
      const rows = unwrap(
        await supabase
          .from('memberships')
          .select('role, organization:organizations(id, name, created_by, created_at)')
          .eq('user_id', user!.id),
      ) as unknown as Array<{ role: OrgRole; organization: Organization | null }>
      return rows
        .filter((r): r is OrgMembership => r.organization !== null)
        .sort((a, b) => a.organization.name.localeCompare(b.organization.name))
    },
  })
}

export function useCreateOrganization() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (name: string): Promise<Organization> =>
      unwrap(await supabase.rpc('create_organization', { p_name: name })) as Organization,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['orgs', 'mine'] }),
  })
}

export function useUpdateOrganization(orgId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (name: string) => {
      const rows = unwrap(await supabase.from('organizations').update({ name }).eq('id', orgId).select('id'))
      if (!rows?.length) throw new Error('Only admins can rename the organization')
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['orgs', 'mine'] }),
  })
}

export function useOrgMembers(orgId: string | null | undefined) {
  return useQuery({
    queryKey: qk.members(orgId ?? 'none'),
    enabled: Boolean(orgId),
    staleTime: 60_000,
    queryFn: async (): Promise<Member[]> => {
      const rows = unwrap(
        await supabase
          .from('memberships')
          .select('user_id, organization_id, role, created_at, profile:profiles(id, email, full_name, avatar_url)')
          .eq('organization_id', orgId!),
      ) as unknown as Array<Omit<Member, 'profile'> & { profile: Profile | null }>
      return rows
        .map((r) => ({ ...r, profile: r.profile ?? { id: r.user_id, email: '', full_name: 'Unknown user', avatar_url: null } }))
        .sort((a, b) => (a.profile.full_name || a.profile.email).localeCompare(b.profile.full_name || b.profile.email))
    },
  })
}

/** Map of user id -> profile for quick lookups (assignee, reporter, authors). */
export function useMemberMap(orgId: string | null | undefined) {
  const query = useOrgMembers(orgId)
  const map = new Map<string, Member>()
  for (const m of query.data ?? []) map.set(m.user_id, m)
  return { ...query, map }
}
