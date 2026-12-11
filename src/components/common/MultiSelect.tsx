import { Check, ChevronsUpDown } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export interface Option {
  value: string
  label: string
  icon?: ReactNode
}

/** Searchable multi-select (Popover + Command). */
export function MultiSelect({ options, value, onChange, placeholder, emptyText = 'No results', label, className, disabled, id }: {
  options: Option[]
  value: string[]
  onChange: (value: string[]) => void
  placeholder: string
  emptyText?: string
  label?: string
  className?: string
  disabled?: boolean
  id?: string
}) {
  const [open, setOpen] = useState(false)
  const selected = options.filter((o) => value.includes(o.value))
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" role="combobox" aria-expanded={open} aria-label={label ?? placeholder}
          disabled={disabled} className={cn('h-9 justify-between font-normal', className)}>
          <span className={cn('truncate', selected.length === 0 && 'text-muted-foreground')}>
            {selected.length === 0 ? placeholder : selected.length <= 2 ? selected.map((s) => s.label).join(', ') : `${selected.length} selected`}
          </span>
          <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="start">
        <Command>
          <CommandInput placeholder="Search…" />
          <CommandList>
            <CommandEmpty>{emptyText}</CommandEmpty>
            <CommandGroup>
              {options.map((o) => (
                <CommandItem key={o.value} value={`${o.label} ${o.value}`} onSelect={() => toggle(o.value)}>
                  <Check className={cn('size-4', value.includes(o.value) ? 'opacity-100' : 'opacity-0')} aria-hidden />
                  {o.icon}
                  <span className="truncate">{o.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
        {value.length > 0 && (
          <div className="border-t p-1">
            <Button type="button" variant="ghost" size="sm" className="w-full" onClick={() => onChange([])}>Clear selection</Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
