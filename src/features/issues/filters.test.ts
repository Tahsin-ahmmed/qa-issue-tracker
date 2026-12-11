import { describe, expect, it } from 'vitest'
import { countActiveFilters, DEFAULT_FILTERS, parseFilters, sanitizeSearch, serializeFilters } from './filters'

const UUID = '6f1c1a1e-1b2c-4d3e-8f90-123456789abc'

describe('issue filters', () => {
  it('round-trips through URL params', () => {
    const f = { ...DEFAULT_FILTERS, project: 'all', priorities: ['high' as const], assignees: ['unassigned', UUID], search: 'login', page: 3, sort: 'priority' as const, dir: 'asc' as const }
    expect(parseFilters(serializeFilters(f))).toEqual(f)
  })
  it('omits defaults from the URL', () => {
    expect(serializeFilters(DEFAULT_FILTERS).toString()).toBe('')
  })
  it('drops invalid values from untrusted URLs', () => {
    const f = parseFilters(new URLSearchParams('project=evil&priority=high,urgent&assignee=x,unassigned&sort=drop table&page=-2&size=999&createdFrom=yesterday'))
    expect(f.project).toBe('current')
    expect(f.priorities).toEqual(['high'])
    expect(f.assignees).toEqual(['unassigned'])
    expect(f.sort).toBe('updated_at')
    expect(f.page).toBe(1)
    expect(f.pageSize).toBe(25)
    expect(f.createdFrom).toBe('')
  })
  it('strips PostgREST syntax characters from search', () => {
    expect(sanitizeSearch('a,b),or(id.eq.1)%_*')).toBe('a b or id.eq.1')
    expect(sanitizeSearch('  login   button ')).toBe('login button')
  })
  it('counts active filters', () => {
    expect(countActiveFilters(DEFAULT_FILTERS)).toBe(0)
    expect(countActiveFilters({ ...DEFAULT_FILTERS, priorities: ['low'], archived: true })).toBe(2)
  })
})
