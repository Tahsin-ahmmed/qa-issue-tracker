/**
 * Extracts files from a paste or drop event's DataTransfer. Screenshots pasted
 * from the clipboard all arrive as "image.png", so generic names are replaced
 * with a timestamped one to keep evidence lists readable.
 */
export function filesFromDataTransfer(data: DataTransfer | null, now: Date = new Date()): File[] {
  if (!data) return []
  const files: File[] = []
  if (data.items?.length) {
    for (const item of Array.from(data.items)) {
      if (item.kind !== 'file') continue
      const file = item.getAsFile()
      if (file) files.push(file)
    }
  } else {
    files.push(...Array.from(data.files ?? []))
  }
  return files.map((file, i) => renamePasted(file, now, files.length > 1 ? i + 1 : 0))
}

const GENERIC_NAME = /^(image|blob|clipboard)(\.\w+)?$/i

function pad(n: number) {
  return String(n).padStart(2, '0')
}

export function renamePasted(file: File, now: Date, index = 0): File {
  if (file.name && !GENERIC_NAME.test(file.name)) return file
  const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg').replace(/[^a-z0-9]/g, '') || 'png'
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`
  const name = `screenshot_${stamp}${index ? `_${index}` : ''}.${ext}`
  return new File([file], name, { type: file.type, lastModified: file.lastModified })
}

/** True when the clipboard also carries plain text that the browser should paste normally. */
export function hasPlainText(data: DataTransfer | null) {
  return Boolean(data?.types?.includes('text/plain') && data.getData('text/plain'))
}
