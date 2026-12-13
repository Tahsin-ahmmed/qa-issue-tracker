import { describe, expect, it } from 'vitest'
import { issueNavState, neighbours, readIssueNav } from './navigation'

describe('issue navigation', () => {
  const state = issueNavState(['WEB-0003', 'WEB-0001', 'WEB-0007'], { label: 'Board', to: '/board' })

  it('reads valid router state and rejects anything else', () => {
    expect(readIssueNav(state)?.keys).toHaveLength(3)
    expect(readIssueNav(null)).toBeNull()
    expect(readIssueNav({ issueNav: { keys: 'x' } })).toBeNull()
  })

  it('finds position and neighbours', () => {
    const nav = readIssueNav(state)
    expect(neighbours(nav, 'web-0001')).toEqual({ index: 1, total: 3, prev: 'WEB-0003', next: 'WEB-0007' })
    expect(neighbours(nav, 'WEB-0003')).toMatchObject({ prev: null, next: 'WEB-0001' })
    expect(neighbours(nav, 'WEB-0007')).toMatchObject({ prev: 'WEB-0001', next: null })
    expect(neighbours(nav, 'WEB-0099')).toBeNull()
    expect(neighbours(null, 'WEB-0001')).toBeNull()
  })
})
