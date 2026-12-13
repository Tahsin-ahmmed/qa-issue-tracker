import { ArrowDownNarrowWide, ArrowUpNarrowWide, KanbanSquare, List, SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import type { SortColumn } from '../filters'
import {
  BOARD_ORDER_LABELS, BOARD_ORDERS, DISPLAY_LABELS, DISPLAY_PROPS, isDefaultView,
  type BoardOrder, type DisplayProp, type ViewMode, type ViewOptions,
} from '../view-options'

const LIST_SORT_LABELS: Record<SortColumn, string> = {
  updated_at: 'Last updated', created_at: 'Created', priority: 'Priority', severity: 'Severity',
  stage_position: 'Status', due_date: 'Due date', title: 'Title', number: 'ID',
}

export function ViewOptionsMenu({ options, onChange, onToggleProp, onReset, listSort, onListSort }: {
  options: ViewOptions
  onChange: (patch: Partial<ViewOptions>) => void
  onToggleProp: (prop: DisplayProp) => void
  onReset: () => void
  listSort: { sort: SortColumn; dir: 'asc' | 'desc' }
  onListSort: (sort: SortColumn, dir: 'asc' | 'desc') => void
}) {
  const board = options.view === 'board'
  const modeButton = (mode: ViewMode, label: string, Icon: typeof List) => (
    <button type="button" aria-pressed={options.view === mode} onClick={() => onChange({ view: mode })}
      className={cn('flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
        options.view === mode ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
      <Icon className="size-4" aria-hidden /> {label}
    </button>
  )

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="icon" aria-label="Display options" title="Display options" className="relative">
          <SlidersHorizontal />
          {!isDefaultView(options) && <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-primary" aria-hidden />}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="p-3">
          <div className="flex gap-1 rounded-lg bg-muted p-1" role="group" aria-label="View">
            {modeButton('list', 'List', List)}
            {modeButton('board', 'Board', KanbanSquare)}
          </div>
        </div>
        <Separator />
        <div className="grid gap-3 p-3 text-sm">
          <div className="grid grid-cols-[90px_minmax(0,1fr)] items-center gap-2">
            <span className="text-muted-foreground">Ordering</span>
            {board ? (
              <Select value={options.boardOrder} onValueChange={(v) => onChange({ boardOrder: v as BoardOrder })}>
                <SelectTrigger className="h-8 w-full" aria-label="Board ordering"><SelectValue /></SelectTrigger>
                <SelectContent>{BOARD_ORDERS.map((o) => <SelectItem key={o} value={o}>{BOARD_ORDER_LABELS[o]}</SelectItem>)}</SelectContent>
              </Select>
            ) : (
              <div className="flex gap-1">
                <Select value={listSort.sort} onValueChange={(v) => onListSort(v as SortColumn, listSort.dir)}>
                  <SelectTrigger className="h-8 min-w-0 flex-1" aria-label="List ordering"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(LIST_SORT_LABELS) as SortColumn[]).map((c) => <SelectItem key={c} value={c}>{LIST_SORT_LABELS[c]}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Button variant="outline" size="icon" className="size-8" onClick={() => onListSort(listSort.sort, listSort.dir === 'asc' ? 'desc' : 'asc')}
                  aria-label={listSort.dir === 'asc' ? 'Ascending. Switch to descending' : 'Descending. Switch to ascending'}>
                  {listSort.dir === 'asc' ? <ArrowUpNarrowWide /> : <ArrowDownNarrowWide />}
                </Button>
              </div>
            )}
          </div>
          {board && (
            <label className="flex items-center justify-between gap-2">
              <span>Show empty columns</span>
              <Switch checked={options.showEmptyColumns} onCheckedChange={(v) => onChange({ showEmptyColumns: v })} aria-label="Show empty columns" />
            </label>
          )}
        </div>
        <Separator />
        <div className="p-3">
          <p className="mb-2 text-xs font-medium text-muted-foreground">Display properties</p>
          <div className="flex flex-wrap gap-1.5">
            {DISPLAY_PROPS.map((p) => {
              const on = options.props.includes(p)
              return (
                <button key={p} type="button" aria-pressed={on} onClick={() => onToggleProp(p)}
                  className={cn('rounded-full border px-2.5 py-1 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                    on ? 'border-transparent bg-secondary text-foreground' : 'text-muted-foreground hover:bg-accent')}>
                  {DISPLAY_LABELS[p]}
                </button>
              )
            })}
          </div>
        </div>
        <Separator />
        <div className="flex justify-end p-2">
          <Button variant="ghost" size="sm" onClick={onReset}>Reset</Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
