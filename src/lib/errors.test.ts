import { describe, expect, it } from 'vitest'
import { AppError, toUserMessage } from './errors'

describe('toUserMessage', () => {
  it('shows deliberate database messages verbatim', () => {
    expect(toUserMessage({ code: 'P0001', message: 'This transition is not allowed by the project workflow' })).toMatch(/not allowed/)
    expect(toUserMessage({ code: '42501', message: 'Only admins can invite members' })).toBe('Only admins can invite members')
  })
  it('hides internal database details', () => {
    expect(toUserMessage({ code: '42501', message: 'permission denied for table issues' })).toBe("You don't have permission to do that.")
    expect(toUserMessage({ code: '23505', message: 'duplicate key value violates unique constraint "labels_name_unique"' })).not.toMatch(/labels_name_unique/)
    expect(toUserMessage({ code: 'XX000', message: 'internal error at line 4' })).toBe('Something went wrong. Please try again.')
  })
  it('passes through AppErrors', () => {
    expect(toUserMessage(new AppError('Custom'))).toBe('Custom')
  })
})
