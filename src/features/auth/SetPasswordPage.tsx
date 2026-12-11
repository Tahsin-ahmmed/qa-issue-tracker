import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { FormField } from '@/components/common/FormField'
import { FullPageSpinner, InlineSpinner } from '@/components/common/FullPageSpinner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toUserMessage } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import { AuthLayout } from './AuthLayout'
import { useAuth } from './AuthProvider'
import { setPasswordSchema, type SetPasswordValues } from './schemas'

/**
 * Landing page for both password-recovery links (?mode=reset) and Supabase Auth
 * invitation links (?mode=invite). supabase-js picks the session up from the URL.
 */
export function SetPasswordPage() {
  const { session, loading } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const isInvite = params.get('mode') === 'invite'
  const [formError, setFormError] = useState<string | null>(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<SetPasswordValues>({
    resolver: zodResolver(setPasswordSchema),
    defaultValues: { full_name: '', password: '', confirm: '' },
  })

  if (loading) return <FullPageSpinner />
  if (!session) {
    return (
      <AuthLayout title="Link expired" footer={<Link to="/login" className="text-primary hover:underline">Back to sign in</Link>}>
        <p className="text-sm text-muted-foreground">
          This link is invalid or has expired. {isInvite ? 'Ask your admin to resend the invitation.' : 'Request a new password reset link.'}
        </p>
      </AuthLayout>
    )
  }

  const submit = handleSubmit(async (values) => {
    setFormError(null)
    const { error } = await supabase.auth.updateUser({
      password: values.password,
      ...(values.full_name ? { data: { full_name: values.full_name } } : {}),
    })
    if (error) return setFormError(toUserMessage(error))
    if (values.full_name) {
      await supabase.from('profiles').update({ full_name: values.full_name }).eq('id', session.user.id)
    }
    await supabase.rpc('accept_pending_invitations')
    toast.success(isInvite ? 'Welcome aboard!' : 'Password updated')
    navigate('/', { replace: true })
  })

  return (
    <AuthLayout
      title={isInvite ? 'Accept your invitation' : 'Choose a new password'}
      description={isInvite ? `Set a password for ${session.user.email} to join your team.` : undefined}
    >
      <form onSubmit={submit} className="grid gap-4" noValidate>
        {isInvite && (
          <FormField id="full_name" label="Full name" error={errors.full_name?.message}>
            <Input id="full_name" autoComplete="name" autoFocus {...register('full_name')} />
          </FormField>
        )}
        <FormField id="password" label="New password" error={errors.password?.message} hint="At least 8 characters.">
          <Input id="password" type="password" autoComplete="new-password" aria-invalid={!!errors.password} {...register('password')} />
        </FormField>
        <FormField id="confirm" label="Confirm password" error={errors.confirm?.message}>
          <Input id="confirm" type="password" autoComplete="new-password" aria-invalid={!!errors.confirm} {...register('confirm')} />
        </FormField>
        {formError && <p role="alert" className="text-sm text-destructive">{formError}</p>}
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting && <InlineSpinner />} {isInvite ? 'Join workspace' : 'Update password'}
        </Button>
      </form>
    </AuthLayout>
  )
}
