import { describe, expect, it } from 'vitest'
import { commentSchema, emptyIssueForm, issueFormSchema, transitionCommentSchema } from './schemas'

const valid = { ...emptyIssueForm, title: 'Checkout crashes', description: 'App crashes on pay' }

describe('issueFormSchema', () => {
  it('accepts a minimal valid issue and normalizes values', () => {
    const r = issueFormSchema.parse({ ...valid, title: '  Checkout crashes  ', due_date: '' })
    expect(r.title).toBe('Checkout crashes')
    expect(r.due_date).toBeNull()
    expect(r.priority).toBe('medium')
  })
  it('requires title and description', () => {
    const r = issueFormSchema.safeParse({ ...valid, title: 'ab', description: '   ' })
    expect(r.success).toBe(false)
    const paths = r.error!.issues.map((i) => i.path[0])
    expect(paths).toEqual(expect.arrayContaining(['title', 'description']))
  })
  it('keeps priority and severity as separate validated enums', () => {
    expect(issueFormSchema.safeParse({ ...valid, priority: 'blocker' }).success).toBe(false)
    expect(issueFormSchema.safeParse({ ...valid, severity: 'blocker', priority: 'low' }).success).toBe(true)
  })
  it('validates assignee ids, labels and dates', () => {
    expect(issueFormSchema.safeParse({ ...valid, assignee_id: 'not-a-uuid' }).success).toBe(false)
    expect(issueFormSchema.safeParse({ ...valid, label_ids: ['x'] }).success).toBe(false)
    expect(issueFormSchema.safeParse({ ...valid, due_date: '12/31/2026' }).success).toBe(false)
    expect(issueFormSchema.safeParse({ ...valid, due_date: '2026-12-31' }).success).toBe(true)
  })
  it('enforces length limits matching the database', () => {
    expect(issueFormSchema.safeParse({ ...valid, title: 'x'.repeat(201) }).success).toBe(false)
    expect(issueFormSchema.safeParse({ ...valid, environment: 'x'.repeat(201) }).success).toBe(false)
  })
})

describe('comment schemas', () => {
  it('rejects blank comments and short failure reasons', () => {
    expect(commentSchema.safeParse({ body: '   ' }).success).toBe(false)
    expect(transitionCommentSchema.safeParse({ comment: 'no' }).success).toBe(false)
    expect(transitionCommentSchema.safeParse({ comment: 'Still fails on Safari' }).success).toBe(true)
  })
})
