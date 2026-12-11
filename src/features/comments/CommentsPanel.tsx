import { zodResolver } from '@hookform/resolvers/zod'
import { format, formatDistanceToNow } from 'date-fns'
import { Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { InlineSpinner } from '@/components/common/FullPageSpinner'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { displayName } from '@/features/issues/format'
import { commentSchema } from '@/features/issues/schemas'
import { toUserMessage } from '@/lib/errors'
import { canDeleteComment } from '@/lib/permissions'
import type { Comment, Member, OrgRole } from '@/types/domain'
import { useCommentMutations, useComments } from './api'

type CommentValues = { body: string }

function CommentEditor({ initial = '', submitLabel, onSubmit, onCancel, autoFocus }: {
  initial?: string
  submitLabel: string
  onSubmit: (body: string) => Promise<void>
  onCancel?: () => void
  autoFocus?: boolean
}) {
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<CommentValues>({
    resolver: zodResolver(commentSchema),
    defaultValues: { body: initial },
  })
  return (
    <form noValidate className="grid gap-2" onSubmit={handleSubmit(async ({ body }) => {
      await onSubmit(body)
      reset({ body: '' })
    })}>
      <Textarea rows={3} placeholder="Add a comment…" aria-label="Comment" autoFocus={autoFocus} aria-invalid={!!errors.body}
        {...register('body')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            e.currentTarget.form?.requestSubmit()
          }
        }} />
      {errors.body && <p role="alert" className="text-xs text-destructive">{errors.body.message}</p>}
      <div className="flex items-center justify-end gap-2">
        <span className="mr-auto hidden text-xs text-muted-foreground sm:inline">Ctrl + Enter to submit</span>
        {onCancel && <Button type="button" variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>}
        <Button type="submit" size="sm" disabled={isSubmitting}>{isSubmitting && <InlineSpinner />} {submitLabel}</Button>
      </div>
    </form>
  )
}

export function CommentsPanel({ issueId, role, userId, members, canComment }: {
  issueId: string
  role: OrgRole
  userId: string
  members: Map<string, Member>
  canComment: boolean
}) {
  const { data: comments = [], isLoading } = useComments(issueId)
  const { add, edit, remove } = useCommentMutations(issueId)
  const [editing, setEditing] = useState<string | null>(null)

  const run = async (fn: () => Promise<unknown>, success?: string) => {
    try {
      await fn()
      if (success) toast.success(success)
    } catch (error) {
      toast.error(toUserMessage(error))
      throw error
    }
  }

  return (
    <div className="grid gap-5">
      {isLoading ? (
        <div className="space-y-3"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
      ) : comments.length === 0 ? (
        <p className="text-sm text-muted-foreground">No comments yet. Start the discussion.</p>
      ) : (
        <ol className="grid gap-4">
          {comments.map((c: Comment) => {
            const author = c.author_id ? members.get(c.author_id)?.profile : null
            const mine = c.author_id === userId
            return (
              <li key={c.id} className="flex gap-3">
                <UserAvatar profile={author} />
                <div className="min-w-0 flex-1 rounded-lg border bg-card px-3 py-2">
                  <div className="flex flex-wrap items-center gap-x-2 text-sm">
                    <span className="font-medium">{author ? displayName(author) : 'Former member'}</span>
                    <time className="text-xs text-muted-foreground" dateTime={c.created_at} title={format(new Date(c.created_at), 'PPpp')}>
                      {formatDistanceToNow(new Date(c.created_at), { addSuffix: true })}
                    </time>
                    {c.edited_at && <span className="text-xs text-muted-foreground">(edited)</span>}
                    <span className="ml-auto flex gap-0.5">
                      {mine && editing !== c.id && (
                        <Button variant="ghost" size="icon-xs" onClick={() => setEditing(c.id)} aria-label="Edit comment"><Pencil /></Button>
                      )}
                      {canDeleteComment(role, c.author_id, userId) && (
                        <ConfirmDialog
                          trigger={<Button variant="ghost" size="icon-xs" aria-label="Delete comment"><Trash2 /></Button>}
                          title="Delete comment?" description="This cannot be undone. The deletion is recorded in the activity history."
                          confirmLabel="Delete" destructive
                          onConfirm={() => run(() => remove.mutateAsync(c.id)).catch(() => undefined)}
                        />
                      )}
                    </span>
                  </div>
                  {editing === c.id ? (
                    <div className="mt-2">
                      <CommentEditor initial={c.body} submitLabel="Save" autoFocus onCancel={() => setEditing(null)}
                        onSubmit={async (body) => {
                          await run(() => edit.mutateAsync({ id: c.id, body }))
                          setEditing(null)
                        }} />
                    </div>
                  ) : (
                    <p className="mt-1 text-sm break-words whitespace-pre-wrap">{c.body}</p>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}
      {canComment && <CommentEditor submitLabel="Comment" onSubmit={(body) => run(() => add.mutateAsync(body))} />}
    </div>
  )
}
