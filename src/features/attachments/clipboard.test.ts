import { describe, expect, it } from 'vitest'
import { filesFromDataTransfer, renamePasted } from './clipboard'

const now = new Date(2026, 11, 11, 9, 5, 7)

function transfer(files: File[]): DataTransfer {
  return {
    items: files.map((f) => ({ kind: 'file', getAsFile: () => f })),
    files,
    types: ['Files'],
    getData: () => '',
  } as unknown as DataTransfer
}

describe('clipboard helpers', () => {
  it('renames generic clipboard screenshots with a timestamp', () => {
    const out = renamePasted(new File(['x'], 'image.png', { type: 'image/png' }), now)
    expect(out.name).toBe('screenshot_2026-12-11_09-05-07.png')
    expect(out.type).toBe('image/png')
  })

  it('keeps real file names', () => {
    const f = new File(['x'], 'login-error.webp', { type: 'image/webp' })
    expect(renamePasted(f, now)).toBe(f)
  })

  it('numbers multiple pasted screenshots and maps jpeg to jpg', () => {
    const out = filesFromDataTransfer(transfer([
      new File(['a'], 'image.jpeg', { type: 'image/jpeg' }),
      new File(['b'], 'image.png', { type: 'image/png' }),
    ]), now)
    expect(out.map((f) => f.name)).toEqual(['screenshot_2026-12-11_09-05-07_1.jpg', 'screenshot_2026-12-11_09-05-07_2.png'])
  })

  it('ignores non-file items and null transfers', () => {
    expect(filesFromDataTransfer(null)).toEqual([])
    const dt = { items: [{ kind: 'string', getAsFile: () => null }], files: [], types: ['text/plain'], getData: () => 'hi' } as unknown as DataTransfer
    expect(filesFromDataTransfer(dt, now)).toEqual([])
  })
})
