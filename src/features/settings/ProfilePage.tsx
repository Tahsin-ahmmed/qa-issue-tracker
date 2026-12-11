import { zodResolver } from '@hookform/resolvers/zod'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { FormField } from '@/components/common/FormField'
import { InlineSpinner } from '@/components/common/FullPageSpinner'
import { PageHeader } from '@/components/common/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/features/auth/AuthProvider'
import { setPasswordSchema } from '@/features/auth/schemas'
import { useMemberMap } from '@/features/organizations/api'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { AppError, toUserMessage, unwrap } from '@/lib/errors'
import { supabase } from '@/lib/supabase'

const profileSchema = z.object({
  full_name: z.string().trim().min(1, 'Name is required').max(120),
  avatar_url: z.string().trim().max(2048).refine((v) => v === '' || /^https:\/\/\S+$/i.test(v), 'Must be an https:// URL'),
})
type ProfileValues = z.infer<typeof profileSchema>
const passwordSchema = setPasswordSchema
type PasswordValues = z.infer<typeof passwordSchema>

export function ProfilePage() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const { organization } = useWorkspace()
  const { map } = useMemberMap(organization.id)
  const me = user ? map.get(user.id)?.profile : undefined
  const profileForm = useForm<ProfileValues>({ resolver: zodResolver(profileSchema), defaultValues: { full_name: '', avatar_url: '' } })
  const passwordForm = useForm<PasswordValues>({ resolver: zodResolver(passwordSchema), defaultValues: { password: '', confirm: '' } })
  useEffect(() => {
    if (me) profileForm.reset({ full_name: me.full_name, avatar_url: me.avatar_url ?? '' })
  }, [me, profileForm])

  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <PageHeader title="Your profile" description={user?.email} />
      <Card>
        <CardHeader><CardTitle className="text-base">Profile</CardTitle><CardDescription>Visible to members of your organizations.</CardDescription></CardHeader>
        <CardContent>
          <form noValidate className="grid gap-4" onSubmit={profileForm.handleSubmit(async (v) => {
            try {
              const rows = unwrap(await supabase.from('profiles').update({ full_name: v.full_name, avatar_url: v.avatar_url || null }).eq('id', user!.id).select('id'))
              if (!rows?.length) throw new AppError('Could not update your profile.')
              await queryClient.invalidateQueries({ queryKey: ['orgs'] })
              toast.success('Profile saved')
            } catch (error) {
              toast.error(toUserMessage(error))
            }
          })}>
            <FormField id="pf-name" label="Full name" error={profileForm.formState.errors.full_name?.message}><Input id="pf-name" {...profileForm.register('full_name')} /></FormField>
            <FormField id="pf-avatar" label="Avatar URL" error={profileForm.formState.errors.avatar_url?.message} hint="Optional https:// image link.">
              <Input id="pf-avatar" type="url" {...profileForm.register('avatar_url')} />
            </FormField>
            <div className="flex justify-end">
              <Button type="submit" disabled={profileForm.formState.isSubmitting}>{profileForm.formState.isSubmitting && <InlineSpinner />} Save profile</Button>
            </div>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Change password</CardTitle></CardHeader>
        <CardContent>
          <form noValidate className="grid gap-4" onSubmit={passwordForm.handleSubmit(async (v) => {
            const { error } = await supabase.auth.updateUser({ password: v.password })
            if (error) return void toast.error(toUserMessage(error))
            passwordForm.reset()
            toast.success('Password changed')
          })}>
            <FormField id="pw-new" label="New password" error={passwordForm.formState.errors.password?.message}>
              <Input id="pw-new" type="password" autoComplete="new-password" {...passwordForm.register('password')} />
            </FormField>
            <FormField id="pw-confirm" label="Confirm password" error={passwordForm.formState.errors.confirm?.message}>
              <Input id="pw-confirm" type="password" autoComplete="new-password" {...passwordForm.register('confirm')} />
            </FormField>
            <div className="flex justify-end">
              <Button type="submit" disabled={passwordForm.formState.isSubmitting}>{passwordForm.formState.isSubmitting && <InlineSpinner />} Change password</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
