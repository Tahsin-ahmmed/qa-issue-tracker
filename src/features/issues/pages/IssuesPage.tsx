import { format, formatDistanceToNow } from 'date-fns'
import { ArrowDown, ArrowUp, ArrowUpDown, Download, ListTodo, Plus } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { InlineSpinner } from '@/components/common/FullPageSpinner'
import { Pagination } from '@/components/common/Pagination'
import { EmptyState, ErrorState, TableSkeleton } from '@/components/common/States'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useMemberMap } from '@/features/organizations/api'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { useLabels, useOrgLabels } from '@/features/projects/labels-api'
import { useStages } from '@/features/workflow/api'
import { downloadCsv, toCsv } from '@/lib/csv'
import { toUserMessage } from '@/lib/errors'
import { canCreateIssue } from '@/lib/permissions'
import { cn } from '@/lib/utils'
import { EXPORT_LIMIT, fetchIssuesForExport, useIssueList, type ResolvedIssueFilters } from '../api'
import { LabelList, PriorityBadge, SeverityIndicator, StageBadge } from '../components/Badges'
import { IssueFilterBar } from '../components/IssueFilterBar'
import { useOpenCreateIssue } from '../CreateIssueProvider'
import { issueNavState } from '../navigation'
import { PAGE_SIZE_OPTIONS, PRIORITY_META, SEVERITY_META } from '../constants'
import { parseFilters, serializeFilters, type IssueFilters, type SortColumn } from '../filters'
import { displayName } from '../format'

function SortHeader({ column, label, filters, onSort, className }: {
  column: SortColumn
  label: string
  filters: IssueFilters
  onSort: (column: SortColumn) => void
  className?: string
}) {
  const active = filters.sort === column
  const Icon = !active ? ArrowUpDown : filters.dir === 'asc' ? ArrowUp : ArrowDown
  return (
    <TableHead className={className} aria-sort={active ? (filters.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => onSort(column)} className="inline-flex items-center gap-1 rounded hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
        {label}
        <Icon className={cn('size-3.5', !active && 'opacity-40')} aria-hidden />
      </button>
    </TableHead>
  )
}

export function IssuesPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { organization, role, projects, project } = useWorkspace()
  const filters = useMemo(() => parseFilters(params), [params])
  const resolved: ResolvedIssueFilters = useMemo(
    () => ({ ...filters, project: filters.project === 'current' ? project?.id ?? 'all' : filters.project }),
    [filters, project?.id],
  )
  const singleProjectId = resolved.project === 'all' ? null : resolved.project
  const { data: members = [], map: memberMap } = useMemberMap(organization.id)
  const { data: stages = [] } = useStages(singleProjectId)
  const projectIds = useMemo(() => projects.map((p) => p.id), [projects])
  const { data: projectLabels = [] } = useLabels(singleProjectId)
  const { data: orgLabels = [] } = useOrgLabels(organization.id, singleProjectId ? [] : projectIds)
  const keyById = new Map(projects.map((p) => [p.id, p.key]))
  const labels = singleProjectId ? projectLabels : orgLabels.map((l) => ({ ...l, projectKey: keyById.get(l.project_id) }))
  const labelMap = new Map([...projectLabels, ...orgLabels].map((l) => [l.id, l]))
  const query = useIssueList(organization.id, resolved)
  const [exporting, setExporting] = useState(false)

  const update = useCallback(
    (patch: Partial<IssueFilters>) => setParams(serializeFilters({ ...parseFilters(params), ...patch }), { replace: true }),
    [params, setParams],
  )
  const onSort = (column: SortColumn) =>
    update({ sort: column, dir: filters.sort === column && filters.dir === 'desc' ? 'asc' : 'desc', page: 1 })

  const exportCsv = async () => {
    setExporting(true)
    try {
      const rows = await fetchIssuesForExport(organization.id, resolved)
      const name = (id: string | null) => (id ? displayName(memberMap.get(id)?.profile) : '')
      const csv = toCsv(
        ['Key', 'Title', 'Project', 'Stage', 'Priority', 'Severity', 'Assignee', 'Reporter', 'Labels', 'Environment',
          'Found in', 'Fixed in', 'Due date', 'Created', 'Updated', 'Archived'],
        rows.map((r) => [
          r.issue_key, r.title, r.project_name, r.stage_name, PRIORITY_META[r.priority].label, SEVERITY_META[r.severity].label,
          name(r.assignee_id), name(r.reporter_id), r.label_ids.map((id) => labelMap.get(id)?.name ?? '').filter(Boolean),
          r.environment, r.found_in_version, r.fixed_in_version, r.due_date ?? '',
          format(new Date(r.created_at), 'yyyy-MM-dd HH:mm'), format(new Date(r.updated_at), 'yyyy-MM-dd HH:mm'),
          r.archived_at ? 'yes' : 'no',
        ]),
      )
      downloadCsv(`issues-${format(new Date(), 'yyyyMMdd-HHmm')}.csv`, csv)
      toast.success(`Exported ${rows.length} issue${rows.length === 1 ? '' : 's'}${rows.length >= EXPORT_LIMIT ? ` (limit ${EXPORT_LIMIT})` : ''}`)
    } catch (error) {
      toast.error(toUserMessage(error))
    } finally {
      setExporting(false)
    }
  }

  const rows = query.data?.rows ?? []
  const navState = issueNavState(rows.map((r) => r.issue_key), { label: 'Issues', to: `/issues${params.toString() ? `?${params}` : ''}` })
  const total = query.data?.total ?? 0
  const openCreateIssue = useOpenCreateIssue()
  const allowCreate = projects.some((p) => canCreateIssue(role, p))

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">All issues</h2>
          <p className="text-sm text-muted-foreground">
            {resolved.project === 'all' ? `Every project in ${organization.name}` : projects.find((p) => p.id === resolved.project)?.name}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportCsv} disabled={exporting || total === 0}>
            {exporting ? <InlineSpinner /> : <Download />} Export CSV
          </Button>
          {allowCreate && <Button onClick={() => openCreateIssue(singleProjectId)} title="New issue (C)"><Plus /> New issue</Button>}
        </div>
      </div>

      <IssueFilterBar filters={filters} onChange={update} projects={projects} stages={stages} labels={labels}
        members={members} singleProject={Boolean(singleProjectId)} />

      <Card className="gap-0 overflow-hidden py-0">
        {query.isLoading ? (
          <TableSkeleton />
        ) : query.isError ? (
          <ErrorState className="m-4" error={query.error} onRetry={() => query.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState className="m-4 border-0" icon={ListTodo} title="No issues found"
            description={params.toString() ? 'Try adjusting or clearing the filters.' : 'Nothing has been reported yet.'}
            action={allowCreate ? <Button size="sm" onClick={() => openCreateIssue(singleProjectId)}><Plus /> Report a bug</Button> : undefined} />
        ) : (
          <div className={cn('overflow-x-auto', query.isFetching && 'opacity-70 transition-opacity')}>
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <SortHeader column="number" label="Key" filters={filters} onSort={onSort} className="w-28 pl-4" />
                  <SortHeader column="title" label="Title" filters={filters} onSort={onSort} />
                  <SortHeader column="stage_position" label="Stage" filters={filters} onSort={onSort} />
                  <SortHeader column="priority" label="Priority" filters={filters} onSort={onSort} />
                  <SortHeader column="severity" label="Severity" filters={filters} onSort={onSort} />
                  <TableHead>Assignee</TableHead>
                  <SortHeader column="due_date" label="Due" filters={filters} onSort={onSort} />
                  <SortHeader column="updated_at" label="Updated" filters={filters} onSort={onSort} className="pr-4" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((issue) => {
                  const assignee = issue.assignee_id ? memberMap.get(issue.assignee_id)?.profile : null
                  return (
                    <TableRow key={issue.id} className="cursor-pointer" onClick={() => navigate(`/issues/${issue.issue_key}`, { state: navState })}>
                      <TableCell className="pl-4 font-mono text-xs text-muted-foreground">
                        <Link to={`/issues/${issue.issue_key}`} state={navState} onClick={(e) => e.stopPropagation()} className="hover:text-primary hover:underline">{issue.issue_key}</Link>
                      </TableCell>
                      <TableCell className="max-w-[420px]">
                        <div className="truncate font-medium">{issue.title}</div>
                        <LabelList ids={issue.label_ids} labels={labelMap} />
                      </TableCell>
                      <TableCell><StageBadge name={issue.stage_name} color={issue.stage_color} /></TableCell>
                      <TableCell><PriorityBadge priority={issue.priority} /></TableCell>
                      <TableCell><SeverityIndicator severity={issue.severity} /></TableCell>
                      <TableCell>
                        {assignee ? (
                          <span className="flex items-center gap-2"><UserAvatar profile={assignee} size="sm" /><span className="max-w-[120px] truncate text-sm">{displayName(assignee)}</span></span>
                        ) : <span className="text-sm text-muted-foreground">Unassigned</span>}
                      </TableCell>
                      <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
                        {issue.due_date ? format(new Date(`${issue.due_date}T00:00:00`), 'MMM d') : '—'}
                      </TableCell>
                      <TableCell className="pr-4 text-sm whitespace-nowrap text-muted-foreground" title={format(new Date(issue.updated_at), 'PPpp')}>
                        {formatDistanceToNow(new Date(issue.updated_at), { addSuffix: true })}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
        {total > 0 && (
          <Pagination page={filters.page} pageSize={filters.pageSize} total={total} pageSizeOptions={PAGE_SIZE_OPTIONS}
            onPageChange={(page) => update({ page })} onPageSizeChange={(pageSize) => update({ pageSize, page: 1 })} />
        )}
      </Card>
    </div>
  )
}
