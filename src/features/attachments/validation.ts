import { z } from 'zod'

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024
export const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm'] as const
export const ACCEPT_ATTRIBUTE = '.png,.jpg,.jpeg,.webp,.mp4,.webm,' + ALLOWED_MIME_TYPES.join(',')

export type FileCheck = { ok: true } | { ok: false; reason: string }

export function validateUpload(file: { name: string; size: number; type: string }): FileCheck {
  if (!(ALLOWED_MIME_TYPES as readonly string[]).includes(file.type)) {
    return { ok: false, reason: `${file.name}: unsupported file type. Use PNG, JPG, WEBP, MP4 or WEBM.` }
  }
  if (file.size <= 0) return { ok: false, reason: `${file.name}: the file is empty.` }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, reason: `${file.name}: larger than 25 MB. Share big recordings as an external link instead.` }
  }
  return { ok: true }
}

/** Storage-safe file name: keeps [A-Za-z0-9._-], adds a unique prefix, max 200 chars. */
export function safeStorageName(original: string, unique: string = crypto.randomUUID().slice(0, 8)): string {
  const dot = original.lastIndexOf('.')
  const ext = dot > 0 ? original.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) : ''
  const base = (dot > 0 ? original.slice(0, dot) : original)
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 120) || 'file'
  return `${Date.now()}-${unique}-${base}${ext ? '.' + ext : ''}`
}

export function buildStoragePath(orgId: string, projectId: string, issueId: string, fileName: string) {
  return `${orgId}/${projectId}/${issueId}/${fileName}`
}

const KNOWN_SOURCES: Array<[RegExp, string]> = [
  [/(^|\.)loom\.com$/i, 'Loom'],
  [/(^|\.)drive\.google\.com$/i, 'Google Drive'],
  [/(^|\.)docs\.google\.com$/i, 'Google Docs'],
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/i, 'YouTube'],
  [/(^|\.)vimeo\.com$/i, 'Vimeo'],
  [/(^|\.)dropbox\.com$/i, 'Dropbox'],
  [/(^|\.)onedrive\.live\.com$|(^|\.)sharepoint\.com$/i, 'OneDrive'],
  [/(^|\.)figma\.com$/i, 'Figma'],
  [/(^|\.)github\.com$/i, 'GitHub'],
]

export function linkSource(url: string): string {
  try {
    const host = new URL(url).hostname
    return KNOWN_SOURCES.find(([re]) => re.test(host))?.[1] ?? host.replace(/^www\./, '')
  } catch {
    return 'Link'
  }
}

/** Only absolute http(s) URLs; blocks javascript:, data:, file:, etc. */
export const evidenceLinkSchema = z.object({
  url: z
    .string()
    .trim()
    .max(2048, 'URL is too long')
    .refine((value) => {
      try {
        const u = new URL(value)
        return (u.protocol === 'https:' || u.protocol === 'http:') && Boolean(u.hostname) && !/\s/.test(value)
      } catch {
        return false
      }
    }, 'Enter a valid http(s) link'),
  title: z.string().trim().max(200),
})
export type EvidenceLinkValues = z.infer<typeof evidenceLinkSchema>

export function isSafeHttpUrl(value: string | null | undefined): boolean {
  if (!value) return false
  return evidenceLinkSchema.shape.url.safeParse(value).success
}
