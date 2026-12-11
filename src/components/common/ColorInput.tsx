import { cn } from '@/lib/utils'

export const SWATCHES = ['#64748b', '#3b82f6', '#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f97316', '#f59e0b', '#22c55e', '#10b981', '#06b6d4', '#0f766e']

export function ColorInput({ value, onChange, id, label = 'Color' }: {
  value: string
  onChange: (v: string) => void
  id?: string
  label?: string
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={label} id={id}>
      {SWATCHES.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={value.toLowerCase() === c} aria-label={c}
          onClick={() => onChange(c)}
          className={cn('size-6 rounded-full border-2 border-transparent outline-none focus-visible:ring-2 focus-visible:ring-ring',
            value.toLowerCase() === c && 'border-foreground/60')}
          style={{ backgroundColor: c }} />
      ))}
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label="Custom color"
        className="h-6 w-8 cursor-pointer rounded border bg-transparent p-0" />
    </div>
  )
}
