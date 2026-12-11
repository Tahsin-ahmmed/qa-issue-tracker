import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { FormField } from '@/components/common/FormField'
import { InlineSpinner } from '@/components/common/FullPageSpinner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { organizationSchema, type OrganizationValues } from '@/features/projects/schemas'
import { toUserMessage } from '@/lib/errors'
import { local } from '@/lib/storage'
import { useCreateOrganization } from './api'

export function CreateOrganizationDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const create = useCreateOrganization()
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<OrganizationValues>({
    resolver: zodResolver(organizationSchema),
    defaultValues: { name: '' },
  })

  const submit = handleSubmit(async ({ name }) => {
    try {
      const org = await create.mutateAsync(name)
      local.set('qa.currentOrg', org.id)
      toast.success(`Created ${org.name}`)
      reset()
      onOpenChange(false)
      window.location.assign('/projects')
    } catch (error) {
      toast.error(toUserMessage(error))
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Create organization</DialogTitle>
            <DialogDescription>You'll be the admin of the new organization.</DialogDescription>
          </DialogHeader>
          <FormField id="org-name" label="Organization name" error={errors.name?.message} required>
            <Input id="org-name" autoFocus aria-invalid={!!errors.name} {...register('name')} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting && <InlineSpinner />} Create</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
