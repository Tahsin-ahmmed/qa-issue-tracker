import { useQuery } from '@tanstack/react-query'
import { unwrap } from '@/lib/errors'
import { qk } from '@/lib/query-keys'
import { supabase } from '@/lib/supabase'
import type { HistoryEntry } from '@/types/domain'

export function useIssueHistory(issueId: string) {
  return useQuery({
    queryKey: qk.history(issueId),
    queryFn: async (): Promise<HistoryEntry[]> =>
      unwrap(await supabase.from('issue_history').select('*').eq('issue_id', issueId).order('id', { ascending: true })) as HistoryEntry[],
  })
}
