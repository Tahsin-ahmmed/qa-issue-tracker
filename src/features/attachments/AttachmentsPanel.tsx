import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { Download, ExternalLink, FileVideo, Link2, Paperclip, Play, Trash2, Upload, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { FormField } from '@/components/common/FormField'
import { InlineSpinner } from '@/components/common/FullPageSpinner'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { displayName, formatBytes } from '@/features/issues/format'
import { toUserMessage } from '@/lib/errors'
import { canDeleteAttachment } from '@/lib/permissions'
import { qk } from '@/lib/query-keys'
import { cn } from '@/lib/utils'
import type { Attachment, Issue, Member, OrgRole } from '@/types/domain'
import { filesFromDataTransfer, hasPlainText } from './clipboard'
import { getDownloadUrl, uploadEvidence, useAttachmentMutations, useAttachments, useSignedUrls } from './api'
import { ACCEPT_ATTRIBUTE, evidenceLinkSchema, isSafeHttpUrl, linkSource, validateUpload, type EvidenceLinkValues } from './validation'

interface UploadItem {
  id: string
  name: string
  progress: number
  error?: string
}

export function useUploadQueue(onUploaded?: () => void) {
  const [items, setItems] = useState<UploadItem[]>([])
  const update = (id: string, patch: Partial<UploadItem>) =>
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)))

  const upload = async (issue: Pick<Issue, 'id' | 'project_id' | 'organization_id'>, files: File[]) => {
    let succeeded = 0
    for (const file of files) {
      const id = crypto.randomUUID()
      const check = validateUpload(file)
      if (!check.ok) {
        setItems((prev) => [...prev, { id, name: file.name, progress: 0, error: check.reason }])
        continue
      }
      setItems((prev) => [...prev, { id, name: file.name, progress: 0 }])
      try {
        await uploadEvidence(issue, file, (p) => update(id, { progress: p }))
        succeeded++
        setItems((prev) => prev.filter((i) => i.id !== id))
      } catch (error) {
        update(id, { error: toUserMessage(error) })
      }
    }
    if (succeeded) onUploaded?.()
    return succeeded
  }

  const dismiss = (id: string) => setItems((prev) => prev.filter((i) => i.id !== id))
  return { items, upload, dismiss }
}

export function UploadProgressList({ items, onDismiss }: { items: UploadItem[]; onDismiss: (id: string) => void }) {
  if (items.length === 0) return null
  return (
    <ul className="grid gap-2" aria-live="polite">
      {items.map((item) => (
        <li key={item.id} className="rounded-md border px-3 py-2 text-sm">
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate">{item.name}</span>
            {item.error ? (
              <Button variant="ghost" size="icon-xs" onClick={() => onDismiss(item.id)} aria-label="Dismiss"><X /></Button>
            ) : (
              <span className="text-xs text-muted-foreground tabular-nums">{Math.round(item.progress * 100)}%</span>
            )}
          </div>
          {item.error ? (
            <p role="alert" className="mt-1 text-xs text-destructive">{item.error}</p>
          ) : (
            <Progress value={item.progress * 100} className="mt-1.5 h-1.5" aria-label={`Uploading ${item.name}`} />
          )}
        </li>
      ))}
    </ul>
  )
}

export function AddLinkDialog({ open, onOpenChange, onSubmit }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (values: EvidenceLinkValues) => Promise<void>
}) {
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<EvidenceLinkValues>({
    resolver: zodResolver(evidenceLinkSchema),
    defaultValues: { url: '', title: '' },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form noValidate className="grid gap-4" onSubmit={(e) => {
          // The dialog is portalled, but React events still bubble to any parent <form>.
          e.stopPropagation()
          void handleSubmit(async (v) => {
            await onSubmit(v)
            reset()
          })(e)
        }}>
          <DialogHeader>
            <DialogTitle>Add evidence link</DialogTitle>
            <DialogDescription>Paste a link to a screen recording or file (Loom, Google Drive, …). Use this for files over 25 MB.</DialogDescription>
          </DialogHeader>
          <FormField id="link-url" label="URL" error={errors.url?.message} required>
            <Input id="link-url" type="url" placeholder="https://www.loom.com/share/…" autoFocus aria-invalid={!!errors.url} {...register('url')} />
          </FormField>
          <FormField id="link-title" label="Title" error={errors.title?.message}>
            <Input id="link-title" placeholder="e.g. Screen recording of the crash" {...register('title')} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting && <InlineSpinner />} Add link</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function Lightbox({ attachment, url, onClose }: { attachment: Attachment | null; url?: string; onClose: () => void }) {
  const isVideo = attachment?.mime_type?.startsWith('video/')
  return (
    <Dialog open={Boolean(attachment)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[min(1100px,calc(100%-2rem))] sm:max-w-[min(1100px,calc(100%-2rem))]">
        <DialogHeader>
          <DialogTitle className="truncate pr-6">{attachment?.file_name}</DialogTitle>
          <DialogDescription>{formatBytes(attachment?.size_bytes)}</DialogDescription>
        </DialogHeader>
        <div className="flex max-h-[75vh] items-center justify-center overflow-auto rounded-md bg-muted">
          {!url ? (
            <Skeleton className="h-64 w-full" />
          ) : isVideo ? (
            <video src={url} controls autoPlay className="max-h-[75vh] max-w-full" />
          ) : (
            <img src={url} alt={attachment?.file_name ?? ''} className="max-h-[75vh] max-w-full object-contain" />
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function AttachmentsPanel({ issue, role, userId, members, canUpload, plain = false }: {
  issue: Pick<Issue, 'id' | 'project_id' | 'organization_id'>
  role: OrgRole
  userId: string
  members: Map<string, Member>
  canUpload: boolean
  /** Frameless, compact style for the issue page. */
  plain?: boolean
}) {
  const queryClient = useQueryClient()
  const { data: attachments = [], isLoading } = useAttachments(issue.id)
  const files = attachments.filter((a) => a.kind === 'file')
  const links = attachments.filter((a) => a.kind === 'link')
  const { data: urls = {} } = useSignedUrls(issue.id, files.map((f) => f.storage_path!).filter(Boolean))
  const { addLink, remove, invalidate } = useAttachmentMutations(issue.id)
  const queue = useUploadQueue(() => {
    invalidate()
    queryClient.invalidateQueries({ queryKey: qk.attachments(issue.id) })
  })
  const inputRef = useRef<HTMLInputElement>(null)
  const [linkOpen, setLinkOpen] = useState(false)
  const [preview, setPreview] = useState<Attachment | null>(null)
  const [dragging, setDragging] = useState(false)

  const onFiles = async (list: FileList | File[] | null) => {
    if (!list?.length) return
    const n = await queue.upload(issue, Array.from(list))
    if (n) toast.success(`${n} file${n > 1 ? 's' : ''} uploaded`)
  }

  // Paste a screenshot anywhere on the issue page (outside dialogs) to attach it as evidence.
  const onFilesRef = useRef(onFiles)
  useEffect(() => { onFilesRef.current = onFiles })
  useEffect(() => {
    if (!canUpload) return
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.('[role="dialog"]')) return
      const files = filesFromDataTransfer(e.clipboardData)
      if (files.length === 0 || hasPlainText(e.clipboardData)) return
      e.preventDefault()
      void onFilesRef.current(files)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [canUpload])

  const download = async (a: Attachment) => {
    try {
      window.open(await getDownloadUrl(a.storage_path!, a.file_name ?? 'evidence'), '_blank', 'noopener')
    } catch (error) {
      toast.error(toUserMessage(error))
    }
  }

  const uploaderName = (id: string | null) => (id ? displayName(members.get(id)?.profile) : 'Unknown')
  const deletable = (a: Attachment) => canDeleteAttachment(role, a.uploaded_by, userId)

  return (
    <Card
      onDragOver={(e) => { if (canUpload) { e.preventDefault(); setDragging(true) } }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { if (canUpload) { e.preventDefault(); setDragging(false); void onFiles(filesFromDataTransfer(e.dataTransfer)) } }}
      className={cn(plain && 'gap-2 rounded-md border-0 bg-transparent py-0 shadow-none', dragging && 'ring-2 ring-primary ring-offset-4')}
    >
      {plain ? (
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Evidence{attachments.length > 0 && <span className="ml-1.5 tabular-nums">{attachments.length}</span>}
          </h3>
          {canUpload && (
            <div className="ml-auto flex gap-1">
              <Button variant="ghost" size="sm" className="h-7 text-muted-foreground" onClick={() => setLinkOpen(true)}><Link2 /> Link</Button>
              <Button variant="ghost" size="sm" className="h-7 text-muted-foreground" onClick={() => inputRef.current?.click()}><Upload /> Upload</Button>
              <input ref={inputRef} type="file" multiple accept={ACCEPT_ATTRIBUTE} className="hidden" aria-label="Upload evidence files"
                onChange={(e) => { void onFiles(e.target.files); e.target.value = '' }} />
            </div>
          )}
        </div>
      ) : (
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Paperclip className="size-4" aria-hidden /> Evidence</CardTitle>
        {canUpload && (
          <CardAction className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setLinkOpen(true)}><Link2 /> Add link</Button>
            <Button size="sm" onClick={() => inputRef.current?.click()}><Upload /> Upload</Button>
            <input ref={inputRef} type="file" multiple accept={ACCEPT_ATTRIBUTE} className="hidden" aria-label="Upload evidence files"
              onChange={(e) => { void onFiles(e.target.files); e.target.value = '' }} />
          </CardAction>
        )}
      </CardHeader>
      )}
      <CardContent className={cn('grid gap-4', plain && 'gap-3 px-0')}>
        <UploadProgressList items={queue.items} onDismiss={queue.dismiss} />
        {isLoading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3"><Skeleton className="h-28" /><Skeleton className="h-28" /></div>
        ) : attachments.length === 0 && queue.items.length === 0 ? (
          plain ? (
            <p className="text-sm text-muted-foreground">
              {canUpload ? 'No evidence yet. Paste (Ctrl+V), drop or upload screenshots and recordings.' : 'No evidence.'}
            </p>
          ) : (
            <p className="rounded-md border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
              No evidence yet.{canUpload && ' Paste (Ctrl+V) or drop screenshots and recordings here (PNG, JPG, WEBP, MP4, WEBM up to 25 MB), or add a link.'}
            </p>
          )
        ) : null}

        {files.length > 0 && (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {files.map((a) => {
              const url = urls[a.storage_path!]
              const isVideo = a.mime_type?.startsWith('video/')
              return (
                <li key={a.id} className="group overflow-hidden rounded-md border bg-card">
                  <button type="button" onClick={() => setPreview(a)} className="relative block aspect-video w-full bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`Preview ${a.file_name}`}>
                    {isVideo ? (
                      <span className="flex h-full items-center justify-center text-muted-foreground">
                        <FileVideo className="size-8" aria-hidden />
                        <Play className="absolute size-6 rounded-full bg-background/80 p-1 text-foreground" aria-hidden />
                      </span>
                    ) : url ? (
                      <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <Skeleton className="h-full w-full" />
                    )}
                  </button>
                  <div className="flex items-start gap-1 p-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium" title={a.file_name ?? ''}>{a.file_name}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {formatBytes(a.size_bytes)} · {format(new Date(a.created_at), 'MMM d, yyyy')} · {uploaderName(a.uploaded_by)}
                      </p>
                    </div>
                    <Button variant="ghost" size="icon-xs" onClick={() => download(a)} aria-label={`Download ${a.file_name}`}><Download /></Button>
                    {deletable(a) && (
                      <ConfirmDialog
                        trigger={<Button variant="ghost" size="icon-xs" aria-label={`Delete ${a.file_name}`}><Trash2 /></Button>}
                        title="Delete this file?" description="The file will be permanently removed from storage." confirmLabel="Delete" destructive
                        onConfirm={() => remove.mutateAsync(a).catch((e) => { toast.error(toUserMessage(e)) })}
                      />
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}

        {links.length > 0 && (
          <ul className="divide-y rounded-md border">
            {links.map((a) => (
              <li key={a.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground"><ExternalLink className="size-4" aria-hidden /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{a.title || a.url}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {linkSource(a.url!)} · {format(new Date(a.created_at), 'MMM d, yyyy')} · {uploaderName(a.uploaded_by)}
                  </p>
                </div>
                {isSafeHttpUrl(a.url) && (
                  <Button variant="outline" size="sm" asChild>
                    <a href={a.url!} target="_blank" rel="noopener noreferrer nofollow">Open <ExternalLink /></a>
                  </Button>
                )}
                {deletable(a) && (
                  <ConfirmDialog
                    trigger={<Button variant="ghost" size="icon-sm" aria-label="Remove link"><Trash2 /></Button>}
                    title="Remove this link?" confirmLabel="Remove" destructive
                    onConfirm={() => remove.mutateAsync(a).catch((e) => { toast.error(toUserMessage(e)) })}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <AddLinkDialog open={linkOpen} onOpenChange={setLinkOpen} onSubmit={async (v) => {
        try {
          await addLink.mutateAsync(v)
          toast.success('Link added')
          setLinkOpen(false)
        } catch (error) {
          toast.error(toUserMessage(error))
        }
      }} />
      <Lightbox attachment={preview} url={preview?.storage_path ? urls[preview.storage_path] : undefined} onClose={() => setPreview(null)} />
    </Card>
  )
}
