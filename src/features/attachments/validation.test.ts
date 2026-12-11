import { describe, expect, it } from 'vitest'
import { buildStoragePath, evidenceLinkSchema, isSafeHttpUrl, linkSource, MAX_UPLOAD_BYTES, safeStorageName, validateUpload } from './validation'

describe('upload validation', () => {
  it('accepts supported images and videos up to 25 MB', () => {
    expect(validateUpload({ name: 'a.png', size: 1000, type: 'image/png' }).ok).toBe(true)
    expect(validateUpload({ name: 'a.webm', size: MAX_UPLOAD_BYTES, type: 'video/webm' }).ok).toBe(true)
  })
  it('rejects other MIME types, empty and oversized files', () => {
    expect(validateUpload({ name: 'a.exe', size: 10, type: 'application/x-msdownload' })).toMatchObject({ ok: false, reason: expect.stringMatching(/unsupported/) })
    expect(validateUpload({ name: 'a.gif', size: 10, type: 'image/gif' }).ok).toBe(false)
    expect(validateUpload({ name: 'a.png', size: 0, type: 'image/png' }).ok).toBe(false)
    expect(validateUpload({ name: 'big.mp4', size: MAX_UPLOAD_BYTES + 1, type: 'video/mp4' })).toMatchObject({ ok: false, reason: expect.stringMatching(/25 MB/) })
  })
  it('builds safe storage names and org/project/issue paths', () => {
    const name = safeStorageName('../../My Screen shot (1).PNG', 'abcd1234')
    expect(name).toMatch(/^\d+-abcd1234-My-Screen-shot-1\.png$/)
    expect(name).not.toContain('/')
    expect(buildStoragePath('o', 'p', 'i', name)).toBe(`o/p/i/${name}`)
  })
})

describe('evidence links', () => {
  it('only allows http(s) URLs', () => {
    expect(evidenceLinkSchema.safeParse({ url: 'https://www.loom.com/share/abc', title: '' }).success).toBe(true)
    for (const bad of ['javascript:alert(1)', 'data:text/html,<script>', 'file:///etc/passwd', 'ftp://x.com', 'not a url', 'https://exa mple.com']) {
      expect(isSafeHttpUrl(bad)).toBe(false)
    }
  })
  it('recognizes common sources', () => {
    expect(linkSource('https://www.loom.com/share/x')).toBe('Loom')
    expect(linkSource('https://drive.google.com/file/d/1')).toBe('Google Drive')
    expect(linkSource('https://videos.example.org/a')).toBe('videos.example.org')
  })
})
