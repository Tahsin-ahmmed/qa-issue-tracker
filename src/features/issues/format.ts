export function formatIssueKey(projectKey: string, issueNumber: number) {
  return `${projectKey}-${String(issueNumber).padStart(4, '0')}`
}

/** Parses "WEB-0001" / "web-1" into its parts. Returns null when malformed. */
export function parseIssueKey(value: string): { projectKey: string; number: number } | null {
  const match = /^([A-Za-z][A-Za-z0-9]{1,9})-(\d{1,9})$/.exec(value.trim())
  if (!match) return null
  const num = Number.parseInt(match[2], 10)
  if (!Number.isSafeInteger(num) || num <= 0) return null
  return { projectKey: match[1].toUpperCase(), number: num }
}

export function formatBytes(bytes: number | null | undefined) {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`
}

export function initials(name: string | null | undefined, fallback = '?') {
  const parts = (name ?? '').trim().split(/[\s@._-]+/).filter(Boolean)
  if (parts.length === 0) return fallback
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

export function displayName(profile: { full_name?: string | null; email?: string | null } | null | undefined) {
  if (!profile) return 'Unknown user'
  return profile.full_name?.trim() || profile.email || 'Unknown user'
}

/** Compact relative age for tight spaces: "now", "23m", "5h", "2d", "3w", "4mo", "1y". */
export function shortAge(date: Date | string, now: Date = new Date()) {
  const seconds = Math.max(0, (now.getTime() - new Date(date).getTime()) / 1000)
  if (seconds < 60) return 'now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d`
  if (days < 30) return `${Math.floor(days / 7)}w`
  if (days < 365) return `${Math.floor(days / 30)}mo`
  return `${Math.floor(days / 365)}y`
}
