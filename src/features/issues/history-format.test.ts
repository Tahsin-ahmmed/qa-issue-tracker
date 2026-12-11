import { describe, expect, it } from 'vitest'
import type { HistoryEntry } from '@/types/domain'
import { describeHistory } from './history-format'

const entry = (over: Partial<HistoryEntry>): HistoryEntry => ({
  id: 1, issue_id: 'i', project_id: 'p', organization_id: 'o', actor_id: 'u', action: 'created',
  field: null, old_value: null, new_value: null, metadata: {}, created_at: '2026-01-01T00:00:00Z', ...over,
})
const names = (id: string | null) => ({ a: 'Alice', b: 'Bob' })[id as 'a' | 'b'] ?? 'Unknown'

describe('describeHistory', () => {
  it('describes assignment changes with names', () => {
    expect(describeHistory(entry({ action: 'assignee_changed', new_value: 'a' }), names)).toBe('assigned the issue to Alice')
    expect(describeHistory(entry({ action: 'assignee_changed', old_value: 'a', new_value: 'b' }), names)).toBe('reassigned the issue from Alice to Bob')
    expect(describeHistory(entry({ action: 'assignee_changed', old_value: 'b' }), names)).toBe('unassigned Bob')
  })
  it('describes workflow and priority events', () => {
    expect(describeHistory(entry({ action: 'qa_failed', old_value: 'QA Testing', new_value: 'QA Failed' }), names)).toBe('failed QA: QA Testing → QA Failed')
    expect(describeHistory(entry({ action: 'reopened', old_value: 'Closed', new_value: 'Reported' }), names)).toMatch(/reopened/)
    expect(describeHistory(entry({ action: 'priority_changed', old_value: 'low', new_value: 'critical' }), names)).toBe('changed priority from Low to Critical')
  })
  it('truncates long titles', () => {
    const text = describeHistory(entry({ action: 'title_changed', old_value: 'a', new_value: 'x'.repeat(200) }), names)
    expect(text.length).toBeLessThan(120)
  })
})
