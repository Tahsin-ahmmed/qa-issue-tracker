import { zodResolver } from '@hookform/resolvers/zod'
import { format } from 'date-fns'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { FormField } from '@/components/common/FormField'
import { InlineSpinner } from '@/components/common/FullPageSpinner'
import { PageHeader } from '@/components/common/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useUserId } from '@/features/auth/AuthProvider'
import { useUpdateOrganization } from '@/features/organizations/api'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { organizationSchema, type OrganizationValues } from '@/features/projects/schemas'
import { useTeamMutations } from '@/features/team/api'
import { toUserMessage } from '@/lib/errors'
import { canManageOrganization, ROLE_DESCRIPTIONS, ROLE_LABELS } from '@/lib/permissions'

export function GeneralSettingsPage() {
  const userId = useUserId()
  const { organization, role, projects, project } = useWorkspace()
  const admin = canManageOrganization(role)
  const rename = useUpdateOrganization(organization.id)
  const { removeMember } = useTeamMutations(organization.id)
  const { register, handleSubmit, reset, formState: { errors, isSubmitting, isDirty } } = useForm<OrganizationValues>({
    resolver: zodResolver(organizationSchema),
    defaultValues: { name: organization.name },
  })
  useEffect(() => reset({ name: organization.name }), [organization.name, reset])

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <PageHeader title="General settings" description="Organization details and your access." />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Organization</CardTitle>
          <CardDescription>Created {format(new Date(organization.created_at), 'PP')} · {projects.length} project{projects.length === 1 ? '' : 's'}</CardDescription>
        </CardHeader>
        <CardContent>
          <form noValidate className="flex flex-wrap items-end gap-3" onSubmit={handleSubmit(async ({ name }) => {
            try {
              await rename.mutateAsync(name)
              toast.success('Organization renamed')
            } catch (error) {
              toast.error(toUserMessage(error))
            }
          })}>
            <FormField id="org-name" label="Name" error={errors.name?.message} className="min-w-64 flex-1"
              hint={admin ? undefined : 'Only admins can rename the organization.'}>
              <Input id="org-name" disabled={!admin} {...register('name')} />
            </FormField>
            {admin && <Button type="submit" disabled={!isDirty || isSubmitting}>{isSubmitting && <InlineSpinner />} Save</Button>}
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Your role</CardTitle></CardHeader>
        <CardContent className="grid gap-2 text-sm">
          <p><Badge>{ROLE_LABELS[role]}</Badge> <span className="ml-2 text-muted-foreground">{ROLE_DESCRIPTIONS[role]}</span></p>
          {project && (
            <p className="text-muted-foreground">
              Current project: <span className="font-medium text-foreground">{project.name}</span>. {admin
                ? <>Configure its <Link to="/settings/workflow" className="text-primary hover:underline">workflow</Link>, <Link to="/settings/labels" className="text-primary hover:underline">labels</Link> or project options on the <Link to="/projects" className="text-primary hover:underline">Projects</Link> page.</>
                : 'Contact an admin to change project settings.'}
            </p>
          )}
        </CardContent>
      </Card>
      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle className="text-base">Leave organization</CardTitle>
          <CardDescription>You'll lose access to all its projects. {role === 'admin' && 'The last admin cannot leave.'}</CardDescription>
        </CardHeader>
        <CardContent>
          <ConfirmDialog
            trigger={<Button variant="destructive">Leave {organization.name}</Button>}
            title={`Leave ${organization.name}?`} description="An admin will need to invite you again to regain access." confirmLabel="Leave" destructive
            onConfirm={async () => {
              try {
                await removeMember.mutateAsync(userId)
                window.location.assign('/')
              } catch (error) {
                toast.error(toUserMessage(error))
              }
            }}
          />
        </CardContent>
      </Card>
    </div>
  )
}
