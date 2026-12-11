import { Link, useNavigate, useSearchParams } from 'react-router'
import { AppError } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import { AuthLayout } from './AuthLayout'
import { LoginForm } from './LoginForm'
import { safeNextPath } from './RequireAuth'

export function LoginPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()

  return (
    <AuthLayout
      title="Sign in"
      description="Welcome back. Sign in to your workspace."
      footer={<>No account yet? <Link to="/signup" className="font-medium text-primary hover:underline">Create one</Link></>}
    >
      <LoginForm
        onSubmit={async ({ email, password }) => {
          const { error } = await supabase.auth.signInWithPassword({ email, password })
          if (error) throw new AppError(error.message === 'Invalid login credentials' ? 'Incorrect email or password.' : error.message)
          navigate(safeNextPath(params.get('next')), { replace: true })
        }}
      />
      <div className="mt-4 text-center text-sm">
        <Link to="/forgot-password" className="text-muted-foreground hover:text-foreground hover:underline">Forgot your password?</Link>
      </div>
    </AuthLayout>
  )
}
