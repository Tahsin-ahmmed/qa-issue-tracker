import { format } from 'date-fns'
import { useState, type ReactNode } from 'react'
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

/**
 * Chart palette (validated with the dataviz validator, light surface #ffffff):
 * series-1 blue / series-2 orange pass CVD and normal-vision separation; orange
 * is < 3:1 against the surface, so every chart ships a visible table view.
 */
export const SERIES = { primary: '#257de0', secondary: '#f47230' }
const AXIS = { stroke: '#94a3b8', fontSize: 12, tickLine: false, axisLine: false } as const
const GRID = '#e2e8f0'

export interface TableColumn<T> { header: string; cell: (row: T) => ReactNode; numeric?: boolean }

/** Card with a Chart / Table toggle so data is never conveyed by color alone. */
export function ChartCard<T>({ title, description, rows, columns, empty, children }: {
  title: string
  description?: string
  rows: T[]
  columns: TableColumn<T>[]
  empty?: boolean
  children: ReactNode
}) {
  const [view, setView] = useState<'chart' | 'table'>('chart')
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        <CardAction>
          <div className="flex rounded-md border p-0.5" role="group" aria-label={`${title} view`}>
            {(['chart', 'table'] as const).map((v) => (
              <Button key={v} size="xs" variant={view === v ? 'secondary' : 'ghost'} aria-pressed={view === v} onClick={() => setView(v)}>
                {v === 'chart' ? 'Chart' : 'Table'}
              </Button>
            ))}
          </div>
        </CardAction>
      </CardHeader>
      <CardContent>
        {empty ? (
          <p className="flex h-56 items-center justify-center text-sm text-muted-foreground">No data for the selected filters.</p>
        ) : view === 'chart' ? (
          <div className="h-56">{children}</div>
        ) : (
          <div className="max-h-56 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-card text-xs text-muted-foreground">
                <tr>{columns.map((c) => <th key={c.header} className={`py-1.5 font-medium ${c.numeric ? 'text-right' : 'text-left'}`}>{c.header}</th>)}</tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r, i) => (
                  <tr key={i}>{columns.map((c) => <td key={c.header} className={`py-1.5 ${c.numeric ? 'text-right tabular-nums' : ''}`}>{c.cell(r)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function ChartTooltip({ active, payload, label, labelFormatter }: {
  active?: boolean
  payload?: Array<{ name?: string; value?: number; color?: string }>
  label?: string | number
  labelFormatter?: (l: string | number) => string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium text-foreground">{labelFormatter && label !== undefined ? labelFormatter(label) : label}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2 text-muted-foreground">
          <span className="size-2 rounded-full" style={{ backgroundColor: p.color }} aria-hidden />
          <span>{p.name}</span>
          <span className="ml-auto pl-3 font-medium text-foreground tabular-nums">{p.value}</span>
        </p>
      ))}
    </div>
  )
}

/** Vertical bars; one series. `colors` lets entity-colored categories (stages) keep their own color. */
export function CategoryBarChart({ data, name, colors, layout = 'vertical-bars' }: {
  data: Array<{ label: string; count: number }>
  name: string
  colors?: string[]
  layout?: 'vertical-bars' | 'horizontal-bars'
}) {
  const horizontal = layout === 'horizontal-bars'
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 4, right: 8, left: horizontal ? 8 : -16, bottom: 0 }} barCategoryGap={horizontal ? 6 : '25%'}>
        <CartesianGrid stroke={GRID} vertical={horizontal} horizontal={!horizontal} />
        {horizontal ? (
          <>
            <XAxis type="number" allowDecimals={false} {...AXIS} />
            <YAxis type="category" dataKey="label" width={110} {...AXIS} tick={{ fontSize: 12, fill: '#475569' }} />
          </>
        ) : (
          <>
            <XAxis dataKey="label" {...AXIS} interval={0} tick={{ fontSize: 11, fill: '#475569' }} />
            <YAxis allowDecimals={false} {...AXIS} />
          </>
        )}
        <Tooltip cursor={{ fill: 'rgba(148,163,184,0.12)' }} content={<ChartTooltip />} />
        <Bar dataKey="count" name={name} fill={SERIES.primary} maxBarSize={horizontal ? 18 : 36}
          radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]} stroke="#ffffff" strokeWidth={2}>
          {colors && data.map((_, i) => <Cell key={i} fill={colors[i]} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

export function TrendLineChart({ data }: { data: Array<{ day: string; created: number; resolved: number }> }) {
  const fmt = (d: string | number) => format(new Date(`${d}T00:00:00`), 'MMM d')
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 4, right: 12, left: -16, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="day" tickFormatter={fmt} minTickGap={24} {...AXIS} />
        <YAxis allowDecimals={false} {...AXIS} />
        <Tooltip cursor={{ stroke: '#94a3b8', strokeDasharray: '3 3' }} content={<ChartTooltip labelFormatter={(l) => format(new Date(`${l}T00:00:00`), 'PP')} />} />
        <Legend iconType="plainline" wrapperStyle={{ fontSize: 12, color: '#475569' }} />
        <Line type="monotone" dataKey="created" name="Created" stroke={SERIES.primary} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#ffffff' }} />
        <Line type="monotone" dataKey="resolved" name="Resolved" stroke={SERIES.secondary} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#ffffff' }} />
      </LineChart>
    </ResponsiveContainer>
  )
}
