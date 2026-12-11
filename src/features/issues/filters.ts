import type { Priority, Severity, StageCategory } from '@/types/domain'
import { DEFAULT_PAGE_SIZE, PAGE_SIZE_OPTIONS, PRIORITIES, SEVERITIES } from './constants'

/** Issue-list filters. Serialized to/from the URL so views are shareable. */
export interface IssueFilters {
  /** A project id, or 'all' for every project in the organization. */
  project: string
  search: string
  stages: string[]
  categories: StageCategory[]
  priorities: Priority[]
  severities: Severity[]
  /** user ids, or 'unassigned' */
  assignees: string[]
  reporters: string[]
  labels: string[]
  environment: string
  createdFrom: string
  createdTo: string
  updatedFrom: string
  updatedTo: string
  archived: boolean
  sort: SortColumn
  dir: 'asc' | 'desc'
  page: number
  pageSize: number
}

export const SORT_COLUMNS = ['updated_at', 'created_at', 'number', 'title', 'priority', 'severity', 'stage_position', 'due_date'] as const
export type SortColumn = (typeof SORT_COLUMNS)[number]

export const DEFAULT_FILTERS: IssueFilters = {
  project: 'current',
  search: '',
  stages: [],
  categories: [],
  priorities: [],
  severities: [],
  assignees: [],
  reporters: [],
  labels: [],
  environment: '',
  createdFrom: '',
  createdTo: '',
  updatedFrom: '',
  updatedTo: '',
  archived: false,
  sort: 'updated_at',
  dir: 'desc',
  page: 1,
  pageSize: DEFAULT_PAGE_SIZE,
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE = /^\d{4}-\d{2}-\d{2}$/
const CATEGORIES: StageCategory[] = ['open', 'in_progress', 'done']

const list = (v: string | null) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : [])
const uuids = (v: string | null) => list(v).filter((s) => UUID.test(s))
const date = (v: string | null) => (v && DATE.test(v) ? v : '')

export function parseFilters(params: URLSearchParams): IssueFilters {
  const project = params.get('project')
  const sort = params.get('sort') as SortColumn | null
  const page = Number.parseInt(params.get('page') ?? '', 10)
  const pageSize = Number.parseInt(params.get('size') ?? '', 10)
  return {
    project: project === 'all' || (project && UUID.test(project)) ? project : 'current',
    search: (params.get('q') ?? '').slice(0, 200),
    stages: uuids(params.get('stage')),
    categories: list(params.get('category')).filter((c): c is StageCategory => CATEGORIES.includes(c as StageCategory)),
    priorities: list(params.get('priority')).filter((p): p is Priority => PRIORITIES.includes(p as Priority)),
    severities: list(params.get('severity')).filter((s): s is Severity => SEVERITIES.includes(s as Severity)),
    assignees: list(params.get('assignee')).filter((s) => s === 'unassigned' || UUID.test(s)),
    reporters: uuids(params.get('reporter')),
    labels: uuids(params.get('label')),
    environment: (params.get('env') ?? '').slice(0, 200),
    createdFrom: date(params.get('createdFrom')),
    createdTo: date(params.get('createdTo')),
    updatedFrom: date(params.get('updatedFrom')),
    updatedTo: date(params.get('updatedTo')),
    archived: params.get('archived') === '1',
    sort: sort && (SORT_COLUMNS as readonly string[]).includes(sort) ? sort : DEFAULT_FILTERS.sort,
    dir: params.get('dir') === 'asc' ? 'asc' : 'desc',
    page: Number.isFinite(page) && page > 0 ? page : 1,
    pageSize: (PAGE_SIZE_OPTIONS as readonly number[]).includes(pageSize) ? pageSize : DEFAULT_PAGE_SIZE,
  }
}

export function serializeFilters(f: IssueFilters): URLSearchParams {
  const p = new URLSearchParams()
  const set = (k: string, v: string | string[] | boolean | number, def?: string | number) => {
    if (Array.isArray(v)) {
      if (v.length) p.set(k, v.join(','))
    } else if (typeof v === 'boolean') {
      if (v) p.set(k, '1')
    } else if (v !== '' && v !== def) {
      p.set(k, String(v))
    }
  }
  set('project', f.project, 'current')
  set('q', f.search)
  set('stage', f.stages)
  set('category', f.categories)
  set('priority', f.priorities)
  set('severity', f.severities)
  set('assignee', f.assignees)
  set('reporter', f.reporters)
  set('label', f.labels)
  set('env', f.environment)
  set('createdFrom', f.createdFrom)
  set('createdTo', f.createdTo)
  set('updatedFrom', f.updatedFrom)
  set('updatedTo', f.updatedTo)
  set('archived', f.archived)
  set('sort', f.sort, DEFAULT_FILTERS.sort)
  set('dir', f.dir, DEFAULT_FILTERS.dir)
  set('page', f.page, 1)
  set('size', f.pageSize, DEFAULT_PAGE_SIZE)
  return p
}

/**
 * Removes characters that have meaning in PostgREST filter syntax (or() lists,
 * ilike wildcards) so user search text can't alter the query structure.
 */
export function sanitizeSearch(value: string): string {
  return value.replace(/[%_*,()"'\\:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)
}

export function countActiveFilters(f: IssueFilters): number {
  return [
    f.stages.length, f.categories.length, f.priorities.length, f.severities.length, f.assignees.length,
    f.reporters.length, f.labels.length, f.environment, f.createdFrom, f.createdTo, f.updatedFrom, f.updatedTo,
    f.archived,
  ].filter(Boolean).length
}

/** Local-time day bounds for inclusive date filters. */
export function startOfDayIso(date: string) {
  return new Date(`${date}T00:00:00`).toISOString()
}

export function endOfDayIso(date: string) {
  return new Date(`${date}T23:59:59.999`).toISOString()
}
