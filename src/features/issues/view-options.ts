import { useState } from 'react'
import { local } from '@/lib/storage'

export type ViewMode = 'list' | 'board'
export type IssueScope = 'all' | 'mine'

export const DISPLAY_PROPS = ['id', 'status', 'priority', 'severity', 'assignee', 'labels', 'due', 'created', 'updated'] as const
export type DisplayProp = (typeof DISPLAY_PROPS)[number]
export const DISPLAY_LABELS: Record<DisplayProp, string> = {
  id: 'ID', status: 'Status', priority: 'Priority', severity: 'Severity', assignee: 'Assignee',
  labels: 'Labels', due: 'Due date', created: 'Created', updated: 'Updated',
}

export const BOARD_ORDERS = ['priority', 'updated', 'created', 'due'] as const
export type BoardOrder = (typeof BOARD_ORDERS)[number]
export const BOARD_ORDER_LABELS: Record<BoardOrder, string> = {
  priority: 'Priority', updated: 'Last updated', created: 'Newest first', due: 'Due date',
}

export interface ViewOptions {
  view: ViewMode
  props: DisplayProp[]
  boardOrder: BoardOrder
  showEmptyColumns: boolean
}

export const DEFAULT_VIEW_OPTIONS: ViewOptions = {
  view: 'list',
  props: ['id', 'status', 'priority', 'severity', 'assignee', 'labels', 'updated'],
  boardOrder: 'priority',
  showEmptyColumns: true,
}

const storageKey = (scope: IssueScope) => `qa.issueView.${scope}`

/** Reads saved options, ignoring anything unknown or malformed. */
export function loadViewOptions(scope: IssueScope, raw: string | null = local.get(storageKey(scope))): ViewOptions {
  try {
    const saved = JSON.parse(raw ?? '{}') as Partial<ViewOptions>
    return {
      view: saved.view === 'board' || saved.view === 'list' ? saved.view : DEFAULT_VIEW_OPTIONS.view,
      props: Array.isArray(saved.props) ? DISPLAY_PROPS.filter((p) => saved.props!.includes(p)) : DEFAULT_VIEW_OPTIONS.props,
      boardOrder: BOARD_ORDERS.includes(saved.boardOrder as BoardOrder) ? (saved.boardOrder as BoardOrder) : DEFAULT_VIEW_OPTIONS.boardOrder,
      showEmptyColumns: typeof saved.showEmptyColumns === 'boolean' ? saved.showEmptyColumns : DEFAULT_VIEW_OPTIONS.showEmptyColumns,
    }
  } catch {
    return DEFAULT_VIEW_OPTIONS
  }
}

export function isDefaultView(o: ViewOptions) {
  return o.boardOrder === DEFAULT_VIEW_OPTIONS.boardOrder && o.showEmptyColumns === DEFAULT_VIEW_OPTIONS.showEmptyColumns &&
    o.props.length === DEFAULT_VIEW_OPTIONS.props.length && o.props.every((p) => DEFAULT_VIEW_OPTIONS.props.includes(p))
}

/** View settings per page (All issues / My issues), remembered on this device. */
export function useViewOptions(scope: IssueScope, initialView?: ViewMode | null) {
  const [options, setOptions] = useState<ViewOptions>(() => {
    const loaded = loadViewOptions(scope)
    return initialView ? { ...loaded, view: initialView } : loaded
  })
  const save = (next: ViewOptions) => {
    setOptions(next)
    local.set(storageKey(scope), JSON.stringify(next))
  }
  return {
    options,
    update: (patch: Partial<ViewOptions>) => save({ ...options, ...patch }),
    toggleProp: (prop: DisplayProp) =>
      save({ ...options, props: options.props.includes(prop) ? options.props.filter((p) => p !== prop) : DISPLAY_PROPS.filter((p) => p === prop || options.props.includes(p)) }),
    reset: () => save({ ...DEFAULT_VIEW_OPTIONS, view: options.view }),
  }
}
