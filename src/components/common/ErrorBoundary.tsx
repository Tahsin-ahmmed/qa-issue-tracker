import { Component, type ErrorInfo, type ReactNode } from 'react'
import { isRouteErrorResponse, useRouteError } from 'react-router'
import { Button } from '@/components/ui/button'

interface State { error: Error | null }

/** Catches render errors so a single broken view doesn't blank the whole app. */
export class ErrorBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Render error', error, info.componentStack)
  }

  render() {
    if (this.state.error) {
      return this.props.fallback ?? <CrashScreen onReset={() => this.setState({ error: null })} />
    }
    return this.props.children
  }
}

function CrashScreen({ onReset, message }: { onReset?: () => void; message?: string }) {
  return (
    <div role="alert" className="flex min-h-[50vh] flex-col items-center justify-center gap-3 p-6 text-center">
      <h2 className="text-lg font-semibold">Something went wrong</h2>
      <p className="max-w-md text-sm text-muted-foreground">{message ?? 'An unexpected error occurred while displaying this page.'}</p>
      <div className="flex gap-2">
        {onReset && <Button variant="outline" onClick={onReset}>Try again</Button>}
        <Button onClick={() => window.location.assign('/')}>Go to dashboard</Button>
      </div>
    </div>
  )
}

export function RouteErrorElement() {
  const error = useRouteError()
  if (isRouteErrorResponse(error) && error.status === 404) {
    return <CrashScreen message="This page does not exist." />
  }
  console.error(error)
  return <CrashScreen />
}
