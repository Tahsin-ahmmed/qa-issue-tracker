import { startOfDay, subDays } from 'date-fns'
import {
  AlertTriangle, ArrowRight, Bug, CheckCircle2, CircleDot, Clock, FlaskConical, Hourglass, Lock, XCircle, type LucideIcon,
} from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { PageHeader } from '@/components/common/PageHeader'
import { CardsSkeleton, ErrorState } from '@/components/common/States'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useUserId } from '@/features/auth/AuthProvider'
import { PriorityBadge, StageBadge } from '@/features/issues/components/Badges'
import { PRIORITY_META } from '@/features/issues/constants'
import { endOfDayIso, startOfDayIso } from '@/features/issues/filters'
import { displayName, shortAge } from '@/features/issues/format'
import { describeHistory } from '@/features/issues/history-format'
import { useMemberMap } from '@/features/organizations/api'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { cn } from '@/lib/utils'
import { useDashboardStats, useRecentActivity } from './api'
import { CategoryBarChart, ChartCard, TrendLineChart } from './Charts'

type RangeKey = 'all' | '7d' | '30d' | '90d' | 'custom'

function StatTile({ label, value, icon: Icon, tone, to }: { label: string; value: number; icon: LucideIcon; tone: string; to?: string }) {
  const body = (
    <Card className="gap-2 py-4 transition-colors hover:border-primary/40">
      <CardContent className="flex items-start justify-between px-4">
        <div>
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{value.toLocaleString()}</p>
        </div>
        <span className={cn('flex size-8 items-center justify-center rounded-md', tone)}><Icon className="size-4" aria-hidden /></span>
      </CardContent>
    </Card>
  )
  return to ? <Link to={to} className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">{body}</Link> : body
}

function ListCard({ title, children, empty }: { title: string; children: ReactNode; empty: boolean }) {
  return (
    <Card className="min-w-0 gap-3">
      <CardHeader><CardTitle className="text-sm">{title}</CardTitle></CardHeader>
      <CardContent className="min-w-0">
        {empty ? <p className="text-sm text-muted-foreground">Nothing yet.</p> : <ul className="-mx-2 grid grid-cols-[minmax(0,1fr)] gap-0.5">{children}</ul>}
      </CardContent>
    </Card>
  )
}

/** One compact row: key + title on one line (truncated), details and a short age below. */
function ActivityRow({ issue, time, children }: {
  issue: { issue_key: string; title: string } | null
  time: string
  children: ReactNode
}) {
  const body = (
    <>
      <span className="flex min-w-0 items-baseline gap-2">
        {issue && <span className="shrink-0 font-mono text-xs text-muted-foreground">{issue.issue_key}</span>}
        <span className="truncate text-sm font-medium group-hover:text-primary" title={issue?.title}>{issue?.title ?? 'Issue no longer available'}</span>
      </span>
      <span className="mt-1 flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
        <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate">{children}</span>
        <time dateTime={time} title={new Date(time).toLocaleString()} className="shrink-0 tabular-nums">{shortAge(time)}</time>
      </span>
    </>
  )
  return (
    <li className="min-w-0">
      {issue ? (
        <Link to={`/issues/${issue.issue_key}`} className="group block rounded-md px-2 py-2 outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">{body}</Link>
      ) : <div className="px-2 py-2">{body}</div>}
    </li>
  )
}

export function DashboardPage() {
  const userId = useUserId()
  const { organization, projects, project } = useWorkspace()
  const { data: members = [], map: memberMap } = useMemberMap(organization.id)
  const [projectFilter, setProjectFilter] = useState<string>(project?.id ?? 'all')
  const [range, setRange] = useState<RangeKey>('all')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [assignee, setAssignee] = useState('all')

  const projectId = projectFilter === 'all' || !projects.some((p) => p.id === projectFilter) ? null : projectFilter
  const { from, to } = useMemo(() => {
    if (range === 'custom') return { from: customFrom ? startOfDayIso(customFrom) : null, to: customTo ? endOfDayIso(customTo) : null }
    if (range === 'all') return { from: null, to: null }
    const days = { '7d': 7, '30d': 30, '90d': 90 }[range]
    return { from: startOfDay(subDays(new Date(), days - 1)).toISOString(), to: null }
  }, [range, customFrom, customTo])

  const params = { orgId: organization.id, projectId, from, to, assigneeId: assignee === 'all' ? null : assignee }
  const stats = useDashboardStats(params)
  const accessibleIds = useMemo(() => projects.map((p) => p.id), [projects])
  const activity = useRecentActivity(organization.id, projectId, accessibleIds)
  const name = (id: string | null) => (id ? displayName(memberMap.get(id)?.profile) : 'Unassigned')
  const issuesLink = (extra: string) => `/issues?project=${projectId ?? 'all'}${extra}`

  const s = stats.data
  const trend = (s?.created_over_time ?? []).map((c, i) => ({ day: c.day, created: c.count, resolved: s?.resolved_over_time[i]?.count ?? 0 }))
  const priorityData = (s?.by_priority ?? []).map((p) => ({ label: PRIORITY_META[p.priority].label, count: p.count }))
  const stageData = (s?.by_stage ?? []).map((st) => ({ label: st.name, count: st.count, color: st.color }))
  const assigneeData = (s?.by_assignee ?? []).slice(0, 8).map((a) => ({ label: name(a.assignee_id), count: a.count }))

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader title="Dashboard" description="Live statistics from your issue data." />

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Dashboard filters">
        <Select value={projectId ?? 'all'} onValueChange={setProjectFilter}>
          <SelectTrigger className="h-9 w-[200px]" aria-label="Project"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All projects</SelectItem>
            {projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.key} · {p.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={range} onValueChange={(v) => setRange(v as RangeKey)}>
          <SelectTrigger className="h-9 w-[170px]" aria-label="Date range"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All time</SelectItem>
            <SelectItem value="7d">Created last 7 days</SelectItem>
            <SelectItem value="30d">Created last 30 days</SelectItem>
            <SelectItem value="90d">Created last 90 days</SelectItem>
            <SelectItem value="custom">Custom range</SelectItem>
          </SelectContent>
        </Select>
        {range === 'custom' && (
          <>
            <Input type="date" className="h-9 w-[150px]" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} aria-label="From date" />
            <Input type="date" className="h-9 w-[150px]" value={customTo} onChange={(e) => setCustomTo(e.target.value)} aria-label="To date" />
          </>
        )}
        <Select value={assignee} onValueChange={setAssignee}>
          <SelectTrigger className="h-9 w-[180px]" aria-label="Assignee"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All assignees</SelectItem>
            <SelectItem value={userId}>Assigned to me</SelectItem>
            {members.filter((m) => m.user_id !== userId).map((m) => <SelectItem key={m.user_id} value={m.user_id}>{displayName(m.profile)}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {stats.isError ? <ErrorState error={stats.error} onRetry={() => stats.refetch()} /> : !s ? <CardsSkeleton count={8} /> : (
        <>
          <div className={cn('grid gap-3 sm:grid-cols-2 lg:grid-cols-4', stats.isFetching && 'opacity-70')}>
            <StatTile label="Total issues" value={s.totals.total} icon={Bug} tone="bg-accent text-accent-foreground" to={issuesLink('')} />
            <StatTile label="Open" value={s.totals.open} icon={CircleDot} tone="bg-slate-100 text-slate-700" to={issuesLink('&category=open')} />
            <StatTile label="In progress" value={s.totals.in_progress} icon={Clock} tone="bg-blue-50 text-blue-700" to={issuesLink('&category=in_progress')} />
            <StatTile label="QA pending" value={s.totals.qa_pending} icon={Hourglass} tone="bg-cyan-50 text-cyan-800" />
            <StatTile label="QA failed" value={s.totals.qa_failed} icon={XCircle} tone="bg-red-50 text-red-700" />
            <StatTile label="QA passed" value={s.totals.qa_passed} icon={CheckCircle2} tone="bg-emerald-50 text-emerald-700" />
            <StatTile label="Closed" value={s.totals.closed} icon={Lock} tone="bg-teal-50 text-teal-800" />
            <StatTile label="Critical & high (open)" value={s.totals.high_priority} icon={AlertTriangle} tone="bg-orange-50 text-orange-700"
              to={issuesLink('&priority=critical,high&category=open,in_progress')} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard title="Created vs resolved" description={`Daily, ${trend.length} days`} rows={trend} empty={trend.every((t) => !t.created && !t.resolved)}
              columns={[{ header: 'Day', cell: (r) => r.day }, { header: 'Created', cell: (r) => r.created, numeric: true }, { header: 'Resolved', cell: (r) => r.resolved, numeric: true }]}>
              <TrendLineChart data={trend} />
            </ChartCard>
            <ChartCard title="Issues by workflow stage" rows={stageData} empty={stageData.length === 0}
              columns={[{ header: 'Stage', cell: (r) => <StageBadge name={r.label} color={r.color} /> }, { header: 'Issues', cell: (r) => r.count, numeric: true }]}>
              <CategoryBarChart data={stageData} name="Issues" colors={stageData.map((d) => d.color)} />
            </ChartCard>
            <ChartCard title="Open issues by priority" rows={priorityData} empty={priorityData.every((p) => !p.count)}
              columns={[{ header: 'Priority', cell: (r) => r.label }, { header: 'Open issues', cell: (r) => r.count, numeric: true }]}>
              <CategoryBarChart data={priorityData} name="Open issues" />
            </ChartCard>
            <ChartCard title="Open issues by assignee" description="Developer workload (top 8)" rows={assigneeData} empty={assigneeData.length === 0}
              columns={[{ header: 'Assignee', cell: (r) => r.label }, { header: 'Open issues', cell: (r) => r.count, numeric: true }]}>
              <CategoryBarChart data={assigneeData} name="Open issues" layout="horizontal-bars" />
            </ChartCard>
          </div>

          <Card className="gap-3">
            <CardHeader><CardTitle className="flex items-center gap-2 text-sm"><FlaskConical className="size-4" aria-hidden /> QA verification activity</CardTitle></CardHeader>
            <CardContent>
              {s.qa_activity.length === 0 ? <p className="text-sm text-muted-foreground">No QA verdicts in this period.</p> : (
                <table className="w-full text-sm">
                  <thead className="text-xs text-muted-foreground"><tr><th className="py-1.5 text-left font-medium">QA engineer</th><th className="text-right font-medium">Passed</th><th className="text-right font-medium">Failed</th><th className="text-right font-medium">Fail rate</th></tr></thead>
                  <tbody className="divide-y">
                    {s.qa_activity.map((q) => (
                      <tr key={q.actor_id}>
                        <td className="py-2"><span className="flex items-center gap-2"><UserAvatar profile={memberMap.get(q.actor_id)?.profile} size="sm" />{name(q.actor_id)}</span></td>
                        <td className="text-right tabular-nums">{q.passed}</td>
                        <td className="text-right tabular-nums">{q.failed}</td>
                        <td className="text-right tabular-nums">{Math.round((q.failed / Math.max(1, q.passed + q.failed)) * 100)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {activity.isError ? <ErrorState error={activity.error} onRetry={() => activity.refetch()} /> : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2 xl:grid-cols-4">
          <ListCard title="Recent status changes" empty={!activity.data?.statusChanges.length}>
            {activity.data?.statusChanges.map((h) => (
              <ActivityRow key={h.id} issue={h.issue} time={h.created_at}>
                <span className="shrink-0 font-medium text-foreground">{name(h.actor_id)}</span>
                {h.old_value && h.new_value ? (
                  <span className="flex min-w-0 items-center gap-1 truncate">
                    <span className="truncate">{h.old_value}</span><ArrowRight className="size-3 shrink-0" aria-label="to" /><span className="truncate">{h.new_value}</span>
                  </span>
                ) : <span className="truncate">{describeHistory(h, name)}</span>}
              </ActivityRow>
            ))}
          </ListCard>
          <ListCard title="Recent comments" empty={!activity.data?.comments.length}>
            {activity.data?.comments.map((c) => (
              <ActivityRow key={c.id} issue={c.issue} time={c.created_at}>
                <span className="shrink-0 font-medium text-foreground">{name(c.author_id)}:</span>
                <span className="truncate">{c.body}</span>
              </ActivityRow>
            ))}
          </ListCard>
          <ListCard title="Recently created" empty={!activity.data?.created.length}>
            {activity.data?.created.map((i) => (
              <ActivityRow key={i.id} issue={i} time={i.created_at}><PriorityBadge priority={i.priority} /></ActivityRow>
            ))}
          </ListCard>
          <ListCard title="Recently updated" empty={!activity.data?.updated.length}>
            {activity.data?.updated.map((i) => (
              <ActivityRow key={i.id} issue={i} time={i.updated_at}><StageBadge name={i.stage_name} color={i.stage_color} /></ActivityRow>
            ))}
          </ListCard>
        </div>
      )}
    </div>
  )
}
