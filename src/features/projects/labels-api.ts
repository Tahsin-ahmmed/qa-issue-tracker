import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AppError, unwrap } from '@/lib/errors'
import { qk } from '@/lib/query-keys'
import { supabase } from '@/lib/supabase'
import type { Label } from '@/types/domain'

export function useLabels(projectId: string | null | undefined) {
  return useQuery({
    queryKey: qk.labels(projectId ?? 'none'),
    enabled: Boolean(projectId),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Label[]> =>
      unwrap(await supabase.from('labels').select('*').eq('project_id', projectId!).order('name')) as Label[],
  })
}

/** Labels of every accessible project in the org (for cross-project lists). */
export function useOrgLabels(orgId: string, projectIds: string[]) {
  return useQuery({
    queryKey: [...qk.orgLabels(orgId), projectIds],
    enabled: projectIds.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Label[]> =>
      unwrap(await supabase.from('labels').select('*').in('project_id', projectIds).order('name')) as Label[],
  })
}

export function useLabelMutations(projectId: string) {
  const queryClient = useQueryClient()
  const onSuccess = () => {
    queryClient.invalidateQueries({ queryKey: qk.labels(projectId) })
    queryClient.invalidateQueries({ queryKey: ['orgs'] })
    queryClient.invalidateQueries({ queryKey: qk.issues() })
  }
  const create = useMutation({
    onSuccess,
    mutationFn: async (input: { name: string; color: string }) => {
      unwrap(await supabase.from('labels').insert({ ...input, project_id: projectId }))
    },
  })
  const update = useMutation({
    onSuccess,
    mutationFn: async ({ id, input }: { id: string; input: { name: string; color: string } }) => {
      const rows = unwrap(await supabase.from('labels').update(input).eq('id', id).select('id'))
      if (!rows?.length) throw new AppError('Only admins can manage labels.')
    },
  })
  const remove = useMutation({
    onSuccess,
    mutationFn: async (id: string) => {
      const rows = unwrap(await supabase.from('labels').delete().eq('id', id).select('id'))
      if (!rows?.length) throw new AppError('Only admins can manage labels.')
    },
  })
  return { create, update, remove }
}
