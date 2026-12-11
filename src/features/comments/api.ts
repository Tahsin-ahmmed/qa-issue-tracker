import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AppError, unwrap } from '@/lib/errors'
import { qk } from '@/lib/query-keys'
import { supabase } from '@/lib/supabase'
import type { Comment } from '@/types/domain'

export function useComments(issueId: string) {
  return useQuery({
    queryKey: qk.comments(issueId),
    queryFn: async (): Promise<Comment[]> =>
      unwrap(await supabase.from('comments').select('*').eq('issue_id', issueId).order('created_at')) as Comment[],
  })
}

export function useCommentMutations(issueId: string) {
  const queryClient = useQueryClient()
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: qk.comments(issueId) })
    queryClient.invalidateQueries({ queryKey: qk.history(issueId) })
    queryClient.invalidateQueries({ queryKey: ['dashboard', 'activity'] })
  }
  // author_id / project_id are set server-side by trigger from the session.
  const add = useMutation({
    mutationFn: async (body: string) => {
      unwrap(await supabase.from('comments').insert({ issue_id: issueId, body }))
    },
    onSuccess: invalidate,
  })
  const edit = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: string }) => {
      const rows = unwrap(await supabase.from('comments').update({ body }).eq('id', id).select('id'))
      if (!rows?.length) throw new AppError('You can only edit your own comments.')
    },
    onSuccess: invalidate,
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const rows = unwrap(await supabase.from('comments').delete().eq('id', id).select('id'))
      if (!rows?.length) throw new AppError('You can only delete your own comments.')
    },
    onSuccess: invalidate,
  })
  return { add, edit, remove }
}
