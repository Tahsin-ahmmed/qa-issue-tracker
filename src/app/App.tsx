import { RouterProvider } from 'react-router/dom'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { isSupabaseConfigured } from '@/lib/env'
import { Providers } from './providers'
import { router } from './router'

function MissingConfig() {
  return (
    <div className="flex min-h-svh items-center justify-center bg-muted/40 p-6">
      <div className="max-w-lg rounded-lg border bg-card p-6 text-sm">
        <h1 className="mb-2 text-lg font-semibold">Supabase is not configured</h1>
        <p className="mb-3 text-muted-foreground">
          Create a <code>.env.local</code> file (see <code>.env.example</code>) with your Supabase project URL and publishable key, then restart the dev server:
        </p>
        <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs">{'VITE_SUPABASE_URL=https://<project-ref>.supabase.co\nVITE_SUPABASE_PUBLISHABLE_KEY=<publishable or anon key>'}</pre>
        <p className="mt-3 text-muted-foreground">On Netlify, set the same variables under Site configuration → Environment variables.</p>
      </div>
    </div>
  )
}

export function App() {
  if (!isSupabaseConfigured) return <MissingConfig />
  return (
    <ErrorBoundary>
      <Providers>
        <RouterProvider router={router} />
      </Providers>
    </ErrorBoundary>
  )
}
