import { describe, expect, it } from 'vitest'
import { projectSchema, suggestProjectKey } from './schemas'

describe('project schema', () => {
  it('uppercases and validates keys', () => {
    expect(projectSchema.parse({ name: 'Website', key: 'web', description: '' }).key).toBe('WEB')
    expect(projectSchema.safeParse({ name: 'Website', key: '1WEB', description: '' }).success).toBe(false)
    expect(projectSchema.safeParse({ name: 'Website', key: 'W', description: '' }).success).toBe(false)
    expect(projectSchema.safeParse({ name: 'Website', key: 'WEB-1', description: '' }).success).toBe(false)
  })
  it('suggests keys from names', () => {
    expect(suggestProjectKey('Website')).toBe('WEB')
    expect(suggestProjectKey('Mobile App')).toBe('MA')
    expect(suggestProjectKey('Backend API')).toBe('BA')
    expect(suggestProjectKey('')).toBe('')
  })
})
