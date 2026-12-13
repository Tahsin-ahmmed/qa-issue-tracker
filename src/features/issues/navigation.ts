/**
 * The ordered list an issue was opened from (board or issue list), carried in
 * router state so the issue page can offer previous/next navigation.
 */
export interface IssueNav {
  keys: string[]
  from: { label: string; to: string }
}

export function issueNavState(keys: string[], from: IssueNav['from']) {
  return { issueNav: { keys, from } satisfies IssueNav }
}

export function readIssueNav(state: unknown): IssueNav | null {
  const nav = (state as { issueNav?: IssueNav } | null)?.issueNav
  if (!nav || !Array.isArray(nav.keys) || typeof nav.from?.to !== 'string') return null
  return nav
}

/** Position of an issue in the list and its neighbours (keys compared case-insensitively). */
export function neighbours(nav: IssueNav | null, key: string) {
  if (!nav) return null
  const index = nav.keys.findIndex((k) => k.toUpperCase() === key.toUpperCase())
  if (index < 0) return null
  return {
    index,
    total: nav.keys.length,
    prev: index > 0 ? nav.keys[index - 1] : null,
    next: index < nav.keys.length - 1 ? nav.keys[index + 1] : null,
  }
}
