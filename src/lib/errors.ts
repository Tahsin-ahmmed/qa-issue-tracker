/**
 * Converts Supabase/PostgREST/Postgres errors into messages that are safe to
 * show users. Messages raised deliberately by our SQL functions (SQLSTATE P0001
 * and our 42501 permission errors) are shown verbatim; everything else is mapped
 * to a generic message so internal details are not leaked.
 */
export interface DbErrorLike {
  code?: string
  message?: string
  details?: string | null
  hint?: string | null
  status?: number
}

export class AppError extends Error {
  readonly code?: string
  constructor(message: string, code?: string) {
    super(message)
    this.name = 'AppError'
    this.code = code
  }
}

const OUR_PERMISSION_MESSAGES = /^(Only admins|You do not have permission|Your role is not allowed|Developers (cannot|can only)|Not authenticated)/

export function toUserMessage(error: unknown): string {
  if (!error) return 'Something went wrong.'
  if (error instanceof AppError) return error.message
  const e = error as DbErrorLike
  const message = typeof e.message === 'string' ? e.message : ''

  switch (e.code) {
    case 'P0001':
      return message || 'The request was rejected.'
    case '42501':
      return OUR_PERMISSION_MESSAGES.test(message) ? message : "You don't have permission to do that."
    case '23505':
      return 'That already exists. Please use a different value.'
    case '23503':
      return 'This item is referenced by other data or refers to something that no longer exists.'
    case '23514':
    case '22P02':
    case '22001':
      return 'Some values are invalid. Please check the form and try again.'
    case 'PGRST116':
      return 'The requested item was not found.'
    case 'PGRST301':
    case 'PGRST303':
      return 'Your session has expired. Please sign in again.'
  }

  // Auth errors from GoTrue carry user-friendly messages.
  if ((error as { name?: string }).name?.startsWith('Auth') && message) return message
  if (error instanceof TypeError && /fetch/i.test(message)) {
    return 'Network error. Check your connection and try again.'
  }
  if (error instanceof Error && error.name === 'AppError') return message
  return 'Something went wrong. Please try again.'
}

/** Throw if a Supabase response carries an error; return data otherwise. */
export function unwrap<T>(result: { data: T; error: DbErrorLike | null }): T {
  if (result.error) throw result.error
  return result.data
}
