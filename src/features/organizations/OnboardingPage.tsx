import { zodResolver } from '@hookform/resolvers/zod'
import { Bug, LogOut } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Navigate, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { FormField } from '@/components/common/FormField'
import { FullPageSpinner, InlineSpinner } from '@/components/common/FullPageSpinner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/features/auth/AuthProvider'
import { organizationSchema, type OrganizationValues } from '@/features/projects/schemas'
import { toUserMessage } from '@/lib/errors'
import { local } from '@/lib/storage'
import { useCreateOrganization, useMyOrganizations } from './api'

export function OnboardingPage() {
  const navigate = useNavigate()
  const { user, signOut } = useAuth()
  const orgs = useMyOrganizations()
  const create = useCreateOrganization()
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<OrganizationValues>({
    resolver: zodResolver(organizationSchema),
    defaultValues: { name: '' },
  })

  if (orgs.isLoading) return <FullPageSpinner />
  if (orgs.data?.length) return <Navigate to="/" replace />

  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-muted/40 px-4">
      <div className="mb-6 flex items-center gap-2 text-lg font-semibold">
        <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground"><Bug className="size-4" aria-hidden /></span>
        QA Issue Tracker
      </div>
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="text-xl">Create your organization</CardTitle>
          <CardDescription>
            You're signed in as {user?.email} but don't belong to an organization yet. Create one to become its admin,
            or ask your admin to invite this email address.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form noValidate className="grid gap-4" onSubmit={handleSubmit(async ({ name }) => {
            try {
              const org = await create.mutateAsync(name)
              local.set('qa.currentOrg', org.id)
              toast.success(`Welcome to ${org.name}! Create your first project next.`)
              navigate('/projects', { replace: true })
            } catch (error) {
              toast.error(toUserMessage(error))
            }
          })}>
            <FormField id="org-name" label="Organization name" error={errors.name?.message} required>
              <Input id="org-name" autoFocus placeholder="e.g. Acme Software" {...register('name')} />
            </FormField>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting && <InlineSpinner />} Create organization</Button>
            <Button type="button" variant="ghost" onClick={() => orgs.refetch()}>I was invited, check again</Button>
          </form>
        </CardContent>
      </Card>
      <Button variant="link" className="mt-4" onClick={async () => { await signOut(); navigate('/login') }}><LogOut /> Sign out</Button>
    </div>
  )
}
