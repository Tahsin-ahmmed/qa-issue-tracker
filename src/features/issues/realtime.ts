import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { qk } from '@/lib/query-keys'
import { supabase } from '@/lib/supabase'

/** Live updates for one issue: comments and field/stage changes by others. */
export function useIssueRealtime(issueId: string | undefined) {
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
