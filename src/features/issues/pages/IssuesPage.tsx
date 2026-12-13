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
import { useUserId } from '@/features/auth/AuthProvider'
import { useMemberMap } from '@/features/organizations/api'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { useLabels, useOrgLabels } from '@/features/projects/labels-api'
import { useStages } from '@/features/workflow/api'
import { BoardView } from '@/features/workflow/BoardPage'
import { downloadCsv, toCsv } from '@/lib/csv'
import { toUserMessage } from '@/lib/errors'
import { canCreateIssue } from '@/lib/permissions'
import { local } from '@/lib/storage'
import { cn } from '@/lib/utils'
import { EXPORT_LIMIT, fetchIssuesForExport, useIssueList, type ResolvedIssueFilters } from '../api'
import { LabelList, PriorityBadge, SeverityIndicator, StageBadge } from '../components/Badges'
import { IssueFilterBar } from '../components/IssueFilterBar'
import { ViewOptionsMenu } from '../components/ViewOptionsMenu'
import { useOpenCreateIssue } from '../CreateIssueProvider'
import { issueNavState } from '../navigation'
import { PAGE_SIZE_OPTIONS, PRIORITY_META, SEVERITY_META } from '../constants'
import { parseFilters, serializeFilters, type IssueFilters, type SortColumn } from '../filters'
import { displayName } from '../format'
import { useViewOptions, type IssueScope } from '../view-options'

type MineTab = 'assigned' | 'reported'
const MINE_TAB_KEY = 'qa.myIssues.tab'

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

export function MyIssuesPage() {
  return <IssuesPage scope="mine" />
}

/** All issues (or My issues) as a filterable list or a Kanban board. */
export function IssuesPage({ scope = 'all' }: { scope?: IssueScope }) {
  const navigate = useNavigate()
  const userId = useUserId()
  const [params, setParams] = useSearchParams()
  const { organization, role, projects, project } = useWorkspace()
  const view = useViewOptions(scope, params.get('view') === 'board' ? 'board' : params.get('view') === 'list' ? 'list' : null)
  const board = view.options.view === 'board'
  const display = view.options.props
  const show = (p: (typeof display)[number]) => display.includes(p)
  const mine = scope === 'mine'
  const [mineTab, setMineTabState] = useState<MineTab>(() => (local.get(MINE_TAB_KEY) === 'reported' ? 'reported' : 'assigned'))
  const setMineTab = (tab: MineTab) => { setMineTabState(tab); local.set(MINE_TAB_KEY, tab) }

  const filters = useMemo(() => parseFilters(params), [params])
  const resolved: ResolvedIssueFilters = useMemo(() => {
    const base = { ...filters, project: filters.project === 'current' ? project?.id ?? 'all' : filters.project }
    if (!mine || !userId) return base
    return mineTab === 'assigned' ? { ...base, assignees: [userId] } : { ...base, reporters: [userId] }
  }, [filters, project?.id, mine, mineTab, userId])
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
  const openCreateIssue = useOpenCreateIssue()
  const allowCreate = projects.some((p) => canCreateIssue(role, p))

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
  const total = query.data?.total ?? 0
  const backTo = mine
    ? { label: 'My issues', to: '/my-issues' }
    : { label: 'Issues', to: `/issues${params.toString() ? `?${params}` : ''}` }
  const navState = issueNavState(rows.map((r) => r.issue_key), backTo)
  const subtitle = board
    ? `Board · ${project?.name ?? 'No project selected'}`
    : resolved.project === 'all' ? `Every project in ${organization.name}` : projects.find((p) => p.id === resolved.project)?.name

  return (
    // On the board the page fills the screen exactly (below the header and main padding); only the columns scroll.
    <div className={board ? 'flex h-[calc(100svh-10rem)] min-h-[420px] min-w-0 flex-col gap-4 md:h-[calc(100svh-6.5rem)]' : 'grid gap-4'}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">{mine ? 'My issues' : 'All issues'}</h2>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {mine && (
            <div className="flex gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Which issues">
              {(['assigned', 'reported'] as const).map((tab) => (
                <button key={tab} type="button" aria-pressed={mineTab === tab} onClick={() => setMineTab(tab)}
                  className={cn('rounded-md px-3 py-1 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                    mineTab === tab ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                  {tab === 'assigned' ? 'Assigned to me' : 'Reported by me'}
                </button>
              ))}
            </div>
          )}
          <ViewOptionsMenu options={view.options} onChange={view.update} onToggleProp={view.toggleProp} onReset={view.reset}
            listSort={{ sort: filters.sort, dir: filters.dir }} onListSort={(sort, dir) => update({ sort, dir, page: 1 })} />
          {!board && (
            <Button variant="outline" onClick={exportCsv} disabled={exporting || total === 0}>
              {exporting ? <InlineSpinner /> : <Download />} Export CSV
            </Button>
          )}
          {allowCreate && <Button onClick={() => openCreateIssue(board ? project?.id : singleProjectId)} title="New issue (C)"><Plus /> New issue</Button>}
        </div>
      </div>

      {board ? (
        <BoardView options={view.options} mine={mine ? mineTab : undefined} backTo={backTo} />
      ) : (
        <>
          <IssueFilterBar filters={filters} onChange={update} projects={projects} stages={stages} labels={labels}
            members={members} singleProject={Boolean(singleProjectId)} lockedPerson={mine ? (mineTab === 'assigned' ? 'assignee' : 'reporter') : undefined} />

          <Card className="gap-0 overflow-hidden py-0">
            {query.isLoading ? (
              <TableSkeleton />
            ) : query.isError ? (
              <ErrorState className="m-4" error={query.error} onRetry={() => query.refetch()} />
            ) : rows.length === 0 ? (
              <EmptyState className="m-4 border-0" icon={ListTodo} title="No issues found"
                description={mine
                  ? (mineTab === 'assigned' ? 'Nothing is assigned to you right now.' : 'You have not reported any issues that match.')
                  : params.toString() ? 'Try adjusting or clearing the filters.' : 'Nothing has been reported yet.'}
                action={allowCreate ? <Button size="sm" onClick={() => openCreateIssue(singleProjectId)}><Plus /> Report a bug</Button> : undefined} />
            ) : (
              <div className={cn('overflow-x-auto', query.isFetching && 'opacity-70 transition-opacity')}>
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40">
                      {show('id') && <SortHeader column="number" label="Key" filters={filters} onSort={onSort} className="w-28 pl-4" />}
                      <SortHeader column="title" label="Title" filters={filters} onSort={onSort} className={show('id') ? undefined : 'pl-4'} />
                      {show('status') && <SortHeader column="stage_position" label="Status" filters={filters} onSort={onSort} />}
                      {show('priority') && <SortHeader column="priority" label="Priority" filters={filters} onSort={onSort} />}
                      {show('severity') && <SortHeader column="severity" label="Severity" filters={filters} onSort={onSort} />}
                      {show('assignee') && <TableHead>Assignee</TableHead>}
                      {show('due') && <SortHeader column="due_date" label="Due" filters={filters} onSort={onSort} />}
                      {show('created') && <SortHeader column="created_at" label="Created" filters={filters} onSort={onSort} />}
                      {show('updated') && <SortHeader column="updated_at" label="Updated" filters={filters} onSort={onSort} className="pr-4" />}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((issue) => {
                      const assignee = issue.assignee_id ? memberMap.get(issue.assignee_id)?.profile : null
                      return (
                        <TableRow key={issue.id} className="cursor-pointer" onClick={() => navigate(`/issues/${issue.issue_key}`, { state: navState })}>
                          {show('id') && (
                            <TableCell className="pl-4 font-mono text-xs text-muted-foreground">
                              <Link to={`/issues/${issue.issue_key}`} state={navState} onClick={(e) => e.stopPropagation()} className="hover:text-primary hover:underline">{issue.issue_key}</Link>
                            </TableCell>
                          )}
                          <TableCell className={cn('max-w-[420px]', !show('id') && 'pl-4')}>
                            <div className="truncate font-medium">{issue.title}</div>
                            {show('labels') && <LabelList ids={issue.label_ids} labels={labelMap} />}
                          </TableCell>
                          {show('status') && <TableCell><StageBadge name={issue.stage_name} color={issue.stage_color} /></TableCell>}
                          {show('priority') && <TableCell><PriorityBadge priority={issue.priority} /></TableCell>}
                          {show('severity') && <TableCell><SeverityIndicator severity={issue.severity} /></TableCell>}
                          {show('assignee') && (
                            <TableCell>
                              {assignee ? (
                                <span className="flex items-center gap-2"><UserAvatar profile={assignee} size="sm" /><span className="max-w-[120px] truncate text-sm">{displayName(assignee)}</span></span>
                              ) : <span className="text-sm text-muted-foreground">Unassigned</span>}
                            </TableCell>
                          )}
                          {show('due') && (
                            <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
                              {issue.due_date ? format(new Date(`${issue.due_date}T00:00:00`), 'MMM d') : '—'}
                            </TableCell>
                          )}
                          {show('created') && (
                            <TableCell className="text-sm whitespace-nowrap text-muted-foreground" title={format(new Date(issue.created_at), 'PPpp')}>
                              {format(new Date(issue.created_at), 'MMM d, yyyy')}
                            </TableCell>
                          )}
                          {show('updated') && (
                            <TableCell className="pr-4 text-sm whitespace-nowrap text-muted-foreground" title={format(new Date(issue.updated_at), 'PPpp')}>
                              {formatDistanceToNow(new Date(issue.updated_at), { addSuffix: true })}
                            </TableCell>
                          )}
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
        </>
      )}
    </div>
  )
}
