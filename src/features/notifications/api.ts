import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { formatIssueKey } from '@/features/issues/format'
import { unwrap } from '@/lib/errors'
import { qk } from '@/lib/query-keys'
import { supabase } from '@/lib/supabase'
import type { Notification } from '@/types/domain'

export interface NotificationItem extends Notification {
  issue_key: string | null
  issue_title: string | null
}

export function useNotifications(userId: string) {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: qk.notifications(userId),
    staleTime: 60_000,
    queryFn: async (): Promise<NotificationItem[]> => {
      const rows = unwrap(
        await supabase
          .from('notifications')
          .select('*, issue:issues(number, title, project:projects(key))')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(30),
      ) as unknown as Array<Notification & { issue: { number: number; title: string; project: { key: string } | null } | null }>
      return rows.map(({ issue, ...n }) => ({
        ...n,
        issue_key: issue?.project ? formatIssueKey(issue.project.key, issue.number) : null,
        issue_title: issue?.title ?? null,
      }))
    },
  })

  // Realtime: refresh when a new notification arrives for this user.
  useEffect(() => {
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        () => queryClient.invalidateQueries({ queryKey: qk.notifications(userId) }))
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [userId, queryClient])

  return query
}

export function useMarkNotificationsRead(userId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (ids: string[] | 'all') => {
      let q = supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', userId).is('read_at', null)
      if (ids !== 'all') q = q.in('id', ids)
      unwrap(await q)
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.notifications(userId) }),
  })
}
