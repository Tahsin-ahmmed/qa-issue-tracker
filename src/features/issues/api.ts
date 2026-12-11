import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AppError, unwrap } from '@/lib/errors'
import { qk } from '@/lib/query-keys'
import { supabase } from '@/lib/supabase'
import type { Issue, IssueListItem, IssueRelation, RelationType } from '@/types/domain'
import { endOfDayIso, sanitizeSearch, startOfDayIso, type IssueFilters } from './filters'
import { parseIssueKey } from './format'
import type { IssueFormValues } from './schemas'

/** Filters resolved against the workspace (project 'current' -> concrete id). */
export type ResolvedIssueFilters = Omit<IssueFilters, 'project'> & { project: string | 'all' }

function buildListQuery(orgId: string, f: ResolvedIssueFilters, count: boolean) {
  let q = supabase
    .from('issue_list')
    .select('*', count ? { count: 'exact' } : undefined)
    .eq('organization_id', orgId)

  if (f.project !== 'all') q = q.eq('project_id', f.project)
  q = f.archived ? q.not('archived_at', 'is', null) : q.is('archived_at', null)
  if (f.stages.length) q = q.in('stage_id', f.stages)
  if (f.categories.length) q = q.in('stage_category', f.categories)
  if (f.priorities.length) q = q.in('priority', f.priorities)
  if (f.severities.length) q = q.in('severity', f.severities)
  if (f.assignees.length) {
    const ids = f.assignees.filter((a) => a !== 'unassigned')
    const unassigned = f.assignees.includes('unassigned')
    if (unassigned && ids.length) q = q.or(`assignee_id.is.null,assignee_id.in.(${ids.join(',')})`)
    else if (unassigned) q = q.is('assignee_id', null)
    else q = q.in('assignee_id', ids)
  }
  if (f.reporters.length) q = q.in('reporter_id', f.reporters)
  if (f.labels.length) q = q.overlaps('label_ids', f.labels)
  const env = sanitizeSearch(f.environment)
  if (env) q = q.ilike('environment', `%${env}%`)
  if (f.createdFrom) q = q.gte('created_at', startOfDayIso(f.createdFrom))
  if (f.createdTo) q = q.lte('created_at', endOfDayIso(f.createdTo))
  if (f.updatedFrom) q = q.gte('updated_at', startOfDayIso(f.updatedFrom))
  if (f.updatedTo) q = q.lte('updated_at', endOfDayIso(f.updatedTo))

  const search = sanitizeSearch(f.search)
  if (search) {
    const key = parseIssueKey(search.replace(/\s/g, ''))
    const clauses = [`title.ilike.%${search}%`, `issue_key.ilike.%${search}%`]
    if (key) clauses.push(`and(project_key.eq.${key.projectKey},number.eq.${key.number})`)
    else if (/^\d{1,9}$/.test(search)) clauses.push(`number.eq.${Number(search)}`)
    q = q.or(clauses.join(','))
  }

  q = q.order(f.sort, { ascending: f.dir === 'asc', nullsFirst: false })
  if (f.sort !== 'number') q = q.order('number', { ascending: false })
  return q
}

export function useIssueList(orgId: string, filters: ResolvedIssueFilters) {
  return useQuery({
    queryKey: qk.issueList({ orgId, ...filters }),
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const from = (filters.page - 1) * filters.pageSize
      const result = await buildListQuery(orgId, filters, true).range(from, from + filters.pageSize - 1)
      if (result.error) throw result.error
      return { rows: (result.data ?? []) as unknown as IssueListItem[], total: result.count ?? 0 }
    },
  })
}

export const EXPORT_LIMIT = 5000

export async function fetchIssuesForExport(orgId: string, filters: ResolvedIssueFilters): Promise<IssueListItem[]> {
  const rows: IssueListItem[] = []
  const batch = 1000
  for (let from = 0; from < EXPORT_LIMIT; from += batch) {
    const data = unwrap(await buildListQuery(orgId, filters, false).range(from, from + batch - 1)) as unknown as IssueListItem[]
    rows.push(...data)
    if (data.length < batch) break
  }
  return rows
}

/** All non-archived issues of one project, for the Kanban board. */
export const BOARD_LIMIT = 1000

export function useBoardIssues(projectId: string | null | undefined) {
  return useQuery({
    queryKey: qk.board(projectId ?? 'none'),
    enabled: Boolean(projectId),
    queryFn: async (): Promise<IssueListItem[]> =>
      unwrap(
        await supabase
          .from('issue_list')
          .select('*')
          .eq('project_id', projectId!)
          .is('archived_at', null)
          .order('updated_at', { ascending: false })
          .limit(BOARD_LIMIT),
      ) as unknown as IssueListItem[],
  })
}

export function useIssueByKey(orgId: string, issueKey: string) {
  return useQuery({
    queryKey: qk.issueByKey(orgId, issueKey.toUpperCase()),
    queryFn: async (): Promise<IssueListItem | null> => {
      const key = parseIssueKey(issueKey)
      if (!key) return null
      const rows = unwrap(
        await supabase
          .from('issue_list')
          .select('*')
          .eq('organization_id', orgId)
          .eq('project_key', key.projectKey)
          .eq('number', key.number)
          .limit(1),
      ) as unknown as IssueListItem[]
      return rows[0] ?? null
    },
  })
}

export function useIssueSearch(projectId: string, search: string, excludeId?: string) {
  const q = sanitizeSearch(search)
  return useQuery({
    queryKey: qk.issueSearch(projectId, q),
    enabled: q.length > 0,
    queryFn: async (): Promise<IssueListItem[]> => {
      const key = parseIssueKey(q.replace(/\s/g, ''))
      const clauses = [`title.ilike.%${q}%`, `issue_key.ilike.%${q}%`]
      if (key) clauses.push(`number.eq.${key.number}`)
      let query = supabase.from('issue_list').select('*').eq('project_id', projectId).or(clauses.join(',')).limit(8)
      if (excludeId) query = query.neq('id', excludeId)
      return unwrap(await query) as unknown as IssueListItem[]
    },
  })
}

function useInvalidateIssue() {
  const queryClient = useQueryClient()
  return (issueId?: string) => {
    queryClient.invalidateQueries({ queryKey: qk.issues() })
    queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    if (issueId) {
      queryClient.invalidateQueries({ queryKey: qk.history(issueId) })
      queryClient.invalidateQueries({ queryKey: qk.comments(issueId) })
    }
  }
}

export function useCreateIssue() {
  const invalidate = useInvalidateIssue()
  return useMutation({
    mutationFn: async ({ projectId, values }: { projectId: string; values: IssueFormValues }): Promise<Issue> =>
      unwrap(
        await supabase.rpc('create_issue', {
          p_project: projectId,
          p_title: values.title,
          p_description: values.description,
          p_steps_to_reproduce: values.steps_to_reproduce,
          p_expected_result: values.expected_result,
          p_actual_result: values.actual_result,
          p_priority: values.priority,
          p_severity: values.severity,
          p_assignee: values.assignee_id,
          p_environment: values.environment,
          p_found_in_version: values.found_in_version,
          p_due_date: values.due_date,
          p_label_ids: values.label_ids,
        }),
      ) as Issue,
    onSuccess: () => invalidate(),
  })
}

export type IssuePatch = Partial<Pick<Issue,
  | 'title' | 'description' | 'steps_to_reproduce' | 'expected_result' | 'actual_result' | 'priority'
  | 'severity' | 'assignee_id' | 'environment' | 'found_in_version' | 'fixed_in_version' | 'due_date'>>

export function useUpdateIssue() {
  const invalidate = useInvalidateIssue()
  return useMutation({
    mutationFn: async ({ issueId, patch }: { issueId: string; patch: IssuePatch }) => {
      const rows = unwrap(await supabase.from('issues').update(patch).eq('id', issueId).select('id'))
      if (!rows?.length) throw new AppError('You do not have permission to edit this issue.')
    },
    onSuccess: (_d, { issueId }) => invalidate(issueId),
  })
}

export function useSetIssueLabels() {
  const invalidate = useInvalidateIssue()
  return useMutation({
    mutationFn: async ({ issueId, labelIds }: { issueId: string; labelIds: string[] }) => {
      unwrap(await supabase.rpc('set_issue_labels', { p_issue: issueId, p_label_ids: labelIds }))
    },
    onSuccess: (_d, { issueId }) => invalidate(issueId),
  })
}

export function useArchiveIssue() {
  const invalidate = useInvalidateIssue()
  return useMutation({
    mutationFn: async ({ issueId, archived }: { issueId: string; archived: boolean }) => {
      unwrap(await supabase.rpc('set_issue_archived', { p_issue: issueId, p_archived: archived }))
    },
    onSuccess: (_d, { issueId }) => invalidate(issueId),
  })
}

/** Secure stage change through the transition_issue RPC (never a direct UPDATE). */
export async function transitionIssue(issueId: string, toStageId: string, comment?: string | null): Promise<Issue> {
  return unwrap(
    await supabase.rpc('transition_issue', { p_issue: issueId, p_to_stage: toStageId, p_comment: comment ?? null }),
  ) as Issue
}

export function useTransitionIssue() {
  const invalidate = useInvalidateIssue()
  return useMutation({
    mutationFn: ({ issueId, toStageId, comment }: { issueId: string; toStageId: string; comment?: string | null }) =>
      transitionIssue(issueId, toStageId, comment),
    onSettled: (_d, _e, { issueId }) => invalidate(issueId),
  })
}

// ---------------------------------------------------------------------------
// Relations
// ---------------------------------------------------------------------------
export interface RelationWithIssue extends IssueRelation {
  other: Pick<IssueListItem, 'id' | 'issue_key' | 'title' | 'stage_name' | 'stage_color'>
  direction: 'outgoing' | 'incoming'
}

export function useIssueRelations(issueId: string) {
  return useQuery({
    queryKey: qk.relations(issueId),
    queryFn: async (): Promise<RelationWithIssue[]> => {
      const rels = unwrap(
        await supabase.from('issue_relations').select('*').or(`source_issue_id.eq.${issueId},target_issue_id.eq.${issueId}`),
      ) as IssueRelation[]
      const otherIds = [...new Set(rels.map((r) => (r.source_issue_id === issueId ? r.target_issue_id : r.source_issue_id)))]
      if (otherIds.length === 0) return []
      const others = unwrap(
        await supabase.from('issue_list').select('id, issue_key, title, stage_name, stage_color').in('id', otherIds),
      ) as RelationWithIssue['other'][]
      const byId = new Map(others.map((o) => [o.id, o]))
      return rels.flatMap((r) => {
        const outgoing = r.source_issue_id === issueId
        const other = byId.get(outgoing ? r.target_issue_id : r.source_issue_id)
        return other ? [{ ...r, other, direction: outgoing ? 'outgoing' as const : 'incoming' as const }] : []
      })
    },
  })
}

export function useAddRelation(issueId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ targetId, type }: { targetId: string; type: RelationType }) => {
      unwrap(await supabase.from('issue_relations').insert({ source_issue_id: issueId, target_issue_id: targetId, relation_type: type }))
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['issue'] })
    },
  })
}

export function useRemoveRelation(issueId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (relationId: string) => {
      const rows = unwrap(await supabase.from('issue_relations').delete().eq('id', relationId).select('id'))
      if (!rows?.length) throw new AppError('You do not have permission to remove this link.')
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.relations(issueId) })
      queryClient.invalidateQueries({ queryKey: qk.history(issueId) })
    },
  })
}
