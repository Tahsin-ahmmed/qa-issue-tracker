import type { HistoryEntry } from '@/types/domain'
import { PRIORITY_META, SEVERITY_META } from './constants'

const FIELD_LABELS: Record<string, string> = {
  steps_to_reproduce: 'steps to reproduce',
  expected_result: 'expected result',
  actual_result: 'actual result',
  environment: 'environment',
  found_in_version: 'found-in version',
  fixed_in_version: 'fixed-in version',
  due_date: 'due date',
}

const RELATION_LABELS: Record<string, string> = {
  relates_to: 'related to',
  blocks: 'blocking',
  duplicates: 'a duplicate of',
}

const quote = (v: string | null | undefined, max = 80) => {
  if (!v) return '(empty)'
  const s = v.replace(/\s+/g, ' ').trim()
  return `"${s.length > max ? s.slice(0, max - 1) + '…' : s}"`
}

/** Human-readable sentence (without the actor) for a history entry. */
export function describeHistory(entry: HistoryEntry, userName: (id: string | null) => string): string {
  const { action, old_value: from, new_value: to } = entry
  switch (action) {
    case 'created':
      return 'created the issue'
    case 'title_changed':
      return `renamed the issue from ${quote(from)} to ${quote(to)}`
    case 'description_changed':
      return 'updated the description'
    case 'priority_changed':
      return `changed priority from ${label(PRIORITY_META, from)} to ${label(PRIORITY_META, to)}`
    case 'severity_changed':
      return `changed severity from ${label(SEVERITY_META, from)} to ${label(SEVERITY_META, to)}`
    case 'assignee_changed':
      if (!to) return `unassigned ${userName(from)}`
      if (!from) return `assigned the issue to ${userName(to)}`
      return `reassigned the issue from ${userName(from)} to ${userName(to)}`
    case 'stage_changed':
      return `moved the issue from ${from} to ${to}`
    case 'qa_passed':
      return `verified the fix: ${from} → ${to}`
    case 'qa_failed':
      return `failed QA: ${from} → ${to}`
    case 'reopened':
      return `reopened the issue: ${from} → ${to}`
    case 'field_changed': {
      const field = FIELD_LABELS[entry.field ?? ''] ?? entry.field ?? 'a field'
      if (!to) return `cleared the ${field}`
      if (entry.field === 'steps_to_reproduce' || entry.field?.endsWith('_result')) return `updated the ${field}`
      return `set the ${field} to ${quote(to)}`
    }
    case 'label_added':
      return `added label ${quote(to)}`
    case 'label_removed':
      return `removed label ${quote(from)}`
    case 'attachment_added':
      return `added evidence ${quote(to, 60)}`
    case 'attachment_removed':
      return `removed evidence ${quote(from, 60)}`
    case 'comment_added':
      return 'commented'
    case 'comment_deleted':
      return 'deleted a comment'
    case 'archived':
      return 'archived the issue'
    case 'restored':
      return 'restored the issue'
    case 'relation_added':
      return `marked this issue as ${RELATION_LABELS[entry.field ?? ''] ?? 'related to'} ${to}`
    case 'relation_removed':
      return `removed the link to ${from}`
    default:
      return 'updated the issue'
  }
}

function label(meta: Record<string, { label: string }>, value: string | null) {
  return (value && meta[value]?.label) || value || '—'
}

export function isStageEvent(entry: HistoryEntry) {
  return ['stage_changed', 'qa_passed', 'qa_failed', 'reopened'].includes(entry.action)
}
