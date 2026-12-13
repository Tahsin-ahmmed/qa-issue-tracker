import { describe, expect, it } from 'vitest'
import { comparePriority } from './constants'
import { displayName, formatBytes, formatIssueKey, initials, parseIssueKey, shortAge } from './format'

describe('issue formatting', () => {
  it('formats and parses issue keys', () => {
    expect(formatIssueKey('WEB', 1)).toBe('WEB-0001')
    expect(formatIssueKey('API', 12345)).toBe('API-12345')
    expect(parseIssueKey('web-0001')).toEqual({ projectKey: 'WEB', number: 1 })
    expect(parseIssueKey('WEB-0')).toBeNull()
    expect(parseIssueKey('1WEB-2')).toBeNull()
    expect(parseIssueKey('WEB 2')).toBeNull()
  })
  it('formats byte sizes', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(25 * 1024 * 1024)).toBe('25 MB')
    expect(formatBytes(null)).toBe('—')
  })
  it('derives initials and display names', () => {
    expect(initials('Ada Lovelace')).toBe('AL')
    expect(initials('qa@example.com')).toBe('QC')
    expect(initials('')).toBe('?')
    expect(displayName({ full_name: ' ', email: 'x@y.z' })).toBe('x@y.z')
    expect(displayName(null)).toBe('Unknown user')
  })
  it('orders priorities from critical to low', () => {
    expect(['low', 'critical', 'medium', 'high'].sort((a, b) => comparePriority(a as never, b as never))).toEqual(['critical', 'high', 'medium', 'low'])
  })
})

describe('shortAge', () => {
  const now = new Date('2026-12-13T12:00:00Z')
  const ago = (ms: number) => new Date(now.getTime() - ms)
  it('formats compact relative ages', () => {
    expect(shortAge(ago(10_000), now)).toBe('now')
    expect(shortAge(ago(23 * 60_000), now)).toBe('23m')
    expect(shortAge(ago(5 * 3_600_000), now)).toBe('5h')
    expect(shortAge(ago(2 * 86_400_000), now)).toBe('2d')
    expect(shortAge(ago(15 * 86_400_000), now)).toBe('2w')
    expect(shortAge(ago(70 * 86_400_000), now)).toBe('2mo')
    expect(shortAge(ago(400 * 86_400_000), now)).toBe('1y')
    expect(shortAge(new Date(now.getTime() + 5000), now)).toBe('now')
  })
})
