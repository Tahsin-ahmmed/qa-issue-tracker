import { zodResolver } from '@hookform/resolvers/zod'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { FormField } from '@/components/common/FormField'
import { InlineSpinner } from '@/components/common/FullPageSpinner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { toUserMessage } from '@/lib/errors'
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '@/lib/permissions'
import type { OrgRole } from '@/types/domain'
import { useInviteMember } from './api'
import { inviteSchema, type InviteValues } from './schemas'

export function InviteMemberDialog({ orgId, open, onOpenChange }: { orgId: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const invite = useInviteMember(orgId)
  const { register, control, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<InviteValues>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: '', role: 'developer' },
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form noValidate className="grid gap-4" onSubmit={handleSubmit(async (values) => {
          try {
            const result = await invite.mutateAsync(values)
            if (result.status === 'added') toast.success(`${values.email} was added to the organization`)
            else if (result.status === 'already_member') toast.info(`${values.email} is already a member`)
            else if (result.status === 'invited' && result.emailSent) toast.success(`Invitation email sent to ${values.email}`)
            else toast.warning(`Invitation saved, but the email could not be sent. Ask ${values.email} to sign up with this address; they will join automatically after confirming it.`, { duration: 10_000 })
            reset({ email: '', role: values.role })
            onOpenChange(false)
          } catch (error) {
            toast.error(toUserMessage(error))
          }
        })}>
          <DialogHeader>
            <DialogTitle>Invite member</DialogTitle>
            <DialogDescription>Existing users are added immediately; new users receive an email invitation.</DialogDescription>
          </DialogHeader>
          <FormField id="inv-email" label="Email" error={errors.email?.message} required>
            <Input id="inv-email" type="email" autoFocus placeholder="name@company.com" {...register('email')} />
          </FormField>
          <FormField id="inv-role" label="Role">
            <Controller control={control} name="role" render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="inv-role" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(['developer', 'qa', 'admin'] as OrgRole[]).map((r) => (
                    <SelectItem key={r} value={r}>
                      <span className="grid"><span>{ROLE_LABELS[r]}</span><span className="text-xs text-muted-foreground">{ROLE_DESCRIPTIONS[r]}</span></span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting && <InlineSpinner />} Send invite</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
