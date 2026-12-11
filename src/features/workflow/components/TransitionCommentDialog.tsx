import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { FormField } from '@/components/common/FormField'
import { InlineSpinner } from '@/components/common/FullPageSpinner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { transitionCommentSchema } from '@/features/issues/schemas'
import type { WorkflowStage } from '@/types/domain'

export function TransitionCommentDialog({ stage, issueKey, onCancel, onConfirm }: {
  stage: WorkflowStage | null
  issueKey?: string
  onCancel: () => void
  onConfirm: (comment: string) => Promise<void>
}) {
  const failing = stage?.qa_outcome === 'failed'
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<{ comment: string }>({
    resolver: zodResolver(transitionCommentSchema),
    defaultValues: { comment: '' },
  })
  useEffect(() => {
    if (stage) reset({ comment: '' })
  }, [stage, reset])

  return (
    <Dialog open={Boolean(stage)} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent>
        <form noValidate className="grid gap-4" onSubmit={handleSubmit(({ comment }) => onConfirm(comment))}>
          <DialogHeader>
            <DialogTitle>{failing ? 'Fail QA' : `Move to ${stage?.name}`}{issueKey ? ` · ${issueKey}` : ''}</DialogTitle>
            <DialogDescription>
              {failing
                ? 'Describe what failed so the developer can reproduce and fix it. This is added as a comment and recorded in the history.'
                : 'This transition requires a comment explaining the reason.'}
            </DialogDescription>
          </DialogHeader>
          <FormField id="transition-comment" label={failing ? 'Failure reason' : 'Comment'} error={errors.comment?.message} required>
            <Textarea id="transition-comment" rows={4} autoFocus aria-invalid={!!errors.comment} {...register('comment')} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
            <Button type="submit" variant={failing ? 'destructive' : 'default'} disabled={isSubmitting}>
              {isSubmitting && <InlineSpinner />} {failing ? 'Mark QA Failed' : `Move to ${stage?.name}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
