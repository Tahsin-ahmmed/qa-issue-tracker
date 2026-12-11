import type { Priority, Severity } from '@/types/domain'

export const PRIORITIES: Priority[] = ['critical', 'high', 'medium', 'low']
export const SEVERITIES: Severity[] = ['blocker', 'critical', 'major', 'minor', 'trivial']

export const PRIORITY_META: Record<Priority, { label: string; className: string; rank: number; color: string }> = {
  critical: { label: 'Critical', className: 'bg-red-50 text-red-700 border-red-200', rank: 0, color: '#dc2626' },
  high: { label: 'High', className: 'bg-orange-50 text-orange-700 border-orange-200', rank: 1, color: '#ea580c' },
  medium: { label: 'Medium', className: 'bg-amber-50 text-amber-700 border-amber-200', rank: 2, color: '#d97706' },
  low: { label: 'Low', className: 'bg-slate-50 text-slate-600 border-slate-200', rank: 3, color: '#64748b' },
}

export const SEVERITY_META: Record<Severity, { label: string; className: string; rank: number; bars: number }> = {
  blocker: { label: 'Blocker', className: 'text-red-700', rank: 0, bars: 5 },
  critical: { label: 'Critical', className: 'text-red-600', rank: 1, bars: 4 },
  major: { label: 'Major', className: 'text-orange-600', rank: 2, bars: 3 },
  minor: { label: 'Minor', className: 'text-amber-600', rank: 3, bars: 2 },
  trivial: { label: 'Trivial', className: 'text-slate-500', rank: 4, bars: 1 },
}

export const PAGE_SIZE_OPTIONS = [25, 50, 100] as const
export const DEFAULT_PAGE_SIZE = 25

export function comparePriority(a: Priority, b: Priority) {
  return PRIORITY_META[a].rank - PRIORITY_META[b].rank
}
