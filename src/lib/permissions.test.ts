import { describe, expect, it } from 'vitest'
import {
  canArchiveIssue, canConfigureWorkflow, canCreateIssue, canDeleteAttachment, canDeleteComment, canEditIssue, canManageMembers,
} from './permissions'

const issue = { assignee_id: 'dev', reporter_id: 'qa', archived_at: null }

describe('permissions', () => {
  it('reserves organization configuration for admins', () => {
    expect(canConfigureWorkflow('admin')).toBe(true)
    expect(canConfigureWorkflow('qa')).toBe(false)
    expect(canManageMembers('developer')).toBe(false)
    expect(canManageMembers(null)).toBe(false)
  })
  it('respects project settings for issue creation', () => {
    const active = { status: 'active' as const, allow_developer_create_issues: false }
    expect(canCreateIssue('qa', active)).toBe(true)
    expect(canCreateIssue('developer', active)).toBe(false)
    expect(canCreateIssue('developer', { ...active, allow_developer_create_issues: true })).toBe(true)
    expect(canCreateIssue('admin', { ...active, status: 'archived' })).toBe(false)
  })
  it('lets developers edit only their own issues', () => {
    expect(canEditIssue('qa', issue, 'someone')).toBe(true)
    expect(canEditIssue('developer', issue, 'dev')).toBe(true)
    expect(canEditIssue('developer', issue, 'other-dev')).toBe(false)
    expect(canEditIssue('admin', { ...issue, archived_at: '2026-01-01' }, 'adm')).toBe(false)
  })
  it('lets admin, QA or the reporter archive', () => {
    expect(canArchiveIssue('developer', issue, 'dev')).toBe(false)
    expect(canArchiveIssue('developer', { reporter_id: 'dev' }, 'dev')).toBe(true)
    expect(canArchiveIssue('qa', issue, 'x')).toBe(true)
  })
  it('lets owners or admins delete comments and attachments', () => {
    expect(canDeleteComment('developer', 'u1', 'u1')).toBe(true)
    expect(canDeleteComment('qa', 'u1', 'u2')).toBe(false)
    expect(canDeleteComment('admin', 'u1', 'u2')).toBe(true)
    expect(canDeleteAttachment('qa', null, 'u2')).toBe(false)
  })
})
