import { ArrowDown, ArrowUp, ChevronsUp, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Label, Priority, Severity } from '@/types/domain'
import { PRIORITY_META, SEVERITY_META } from '../constants'

const PRIORITY_ICON = { critical: ChevronsUp, high: ArrowUp, medium: Minus, low: ArrowDown }

export function PriorityBadge({ priority, className }: { priority: Priority; className?: string }) {
  const meta = PRIORITY_META[priority]
  const Icon = PRIORITY_ICON[priority]
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium', meta.className, className)}>
      <Icon className="size-3" aria-hidden />
      {meta.label}
    </span>
  )
}

export function SeverityIndicator({ severity, showLabel = true, className }: { severity: Severity; showLabel?: boolean; className?: string }) {
  const meta = SEVERITY_META[severity]
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium', meta.className, className)} title={`Severity: ${meta.label}`}>
      <span className="flex items-end gap-px" aria-hidden>
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={cn('w-1 rounded-sm', n <= meta.bars ? 'bg-current' : 'bg-current/20')} style={{ height: 3 + n * 2 }} />
        ))}
      </span>
      {showLabel ? meta.label : <span className="sr-only">Severity {meta.label}</span>}
    </span>
  )
}

export function StageBadge({ name, color, className }: { name: string; color: string; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border bg-card px-2 py-0.5 text-xs font-medium whitespace-nowrap', className)}>
      <span className="size-2 rounded-full" style={{ backgroundColor: color }} aria-hidden />
      {name}
    </span>
  )
}

export function LabelChip({ label, className }: { label: Pick<Label, 'name' | 'color'>; className?: string }) {
  return (
    <span
      className={cn('inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium', className)}
      style={{ backgroundColor: `${label.color}1a`, color: label.color, boxShadow: `inset 0 0 0 1px ${label.color}40` }}
    >
      {label.name}
    </span>
  )
}

export function LabelList({ ids, labels, max = 3 }: { ids: string[]; labels: Map<string, Label>; max?: number }) {
  const items = ids.map((id) => labels.get(id)).filter((l): l is Label => Boolean(l))
  if (items.length === 0) return null
  return (
    <span className="flex flex-wrap gap-1">
      {items.slice(0, max).map((l) => <LabelChip key={l.id} label={l} />)}
      {items.length > max && <span className="text-[11px] text-muted-foreground">+{items.length - max}</span>}
    </span>
  )
}
