import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { unwrap } from '@/lib/errors'
import { qk } from '@/lib/query-keys'
import { supabase } from '@/lib/supabase'
import type { Comment, HistoryEntry, IssueListItem, Priority } from '@/types/domain'

export interface DashboardStats {
  range: { from: string; to: string }
  totals: {
    total: number
    open: number
    in_progress: number
    done: number
    qa_pending: number
    qa_failed: number
    qa_passed: number
    closed: number
    high_priority: number
  }
  by_priority: Array<{ priority: Priority; count: number }>
  by_stage: Array<{ name: string; color: string; position: number; count: number }>
  by_assignee: Array<{ assignee_id: string | null; count: number }>
  created_over_time: Array<{ day: string; count: number }>
  resolved_over_time: Array<{ day: string; count: number }>
  qa_activity: Array<{ actor_id: string; passed: number; failed: number }>
}

export interface DashboardParams {
  orgId: string
  projectId: string | null
  from: string | null
  to: string | null
  assigneeId: string | null
}

/** Aggregates come from the dashboard_stats RPC (RLS-scoped, real data only). */
export function useDashboardStats(params: DashboardParams) {
  return useQuery({
    queryKey: qk.dashboard(params),
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<DashboardStats> =>
      unwrap(
        await supabase.rpc('dashboard_stats', {
          p_org: params.orgId,
          p_project: params.projectId,
          p_from: params.from,
          p_to: params.to,
          p_assignee: params.assigneeId,
        }),
      ) as DashboardStats,
  })
}

export interface ActivityItem extends HistoryEntry {
  issue: Pick<IssueListItem, 'id' | 'issue_key' | 'title'> | null
}

export interface RecentActivity {
  statusChanges: ActivityItem[]
  comments: Array<Comment & { issue: ActivityItem['issue'] }>
  created: IssueListItem[]
  updated: IssueListItem[]
}

export function useRecentActivity(orgId: string, projectId: string | null, accessibleProjectIds: string[]) {
  return useQuery({
    queryKey: [...qk.activity(orgId, projectId), accessibleProjectIds],
    queryFn: async (): Promise<RecentActivity> => {
      const scope = <T extends { eq: (c: string, v: string) => T }>(q: T) => (projectId ? q.eq('project_id', projectId) : q)
      const [history, comments, created, updated] = await Promise.all([
        scope(supabase.from('issue_history').select('*').eq('organization_id', orgId))
          .in('action', ['stage_changed', 'qa_passed', 'qa_failed', 'reopened'])
          .order('id', { ascending: false }).limit(8),
        supabase.from('comments').select('*').in('project_id', projectId ? [projectId] : accessibleProjectIds)
          .order('created_at', { ascending: false }).limit(6),
        scope(supabase.from('issue_list').select('*').eq('organization_id', orgId)).is('archived_at', null)
          .order('created_at', { ascending: false }).limit(6),
        scope(supabase.from('issue_list').select('*').eq('organization_id', orgId)).is('archived_at', null)
          .order('updated_at', { ascending: false }).limit(6),
      ])
      const historyRows = unwrap(history) as HistoryEntry[]
      const commentRows = unwrap(comments) as unknown as Comment[]
      const issueIds = [...new Set([...historyRows.map((h) => h.issue_id), ...commentRows.map((c) => c.issue_id)])]
      const issues = issueIds.length
        ? (unwrap(await supabase.from('issue_list').select('id, issue_key, title').in('id', issueIds)) as ActivityItem['issue'][])
        : []
      const byId = new Map(issues.map((i) => [i!.id, i]))
      return {
        statusChanges: historyRows.map((h) => ({ ...h, issue: byId.get(h.issue_id) ?? null })),
        comments: commentRows.map((c) => ({ ...c, issue: byId.get(c.issue_id) ?? null })),
        created: unwrap(created) as unknown as IssueListItem[],
        updated: unwrap(updated) as unknown as IssueListItem[],
      }
    },
  })
}
