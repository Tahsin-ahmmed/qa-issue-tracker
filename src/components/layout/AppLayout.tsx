import { Outlet, useLocation } from 'react-router'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { CreateIssueProvider } from '@/features/issues/CreateIssueProvider'
import { ProjectSelector } from '@/features/projects/ProjectSelector'
import { Header } from './Header'
import { Sidebar } from './Sidebar'

export function AppLayout() {
  const location = useLocation()
  return (
    <CreateIssueProvider>
    <div className="flex min-h-svh bg-background">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header />
        <div className="border-b px-4 py-2 md:hidden">
          <ProjectSelector className="w-full" />
        </div>
        <main id="main" className="flex-1 px-4 py-6 lg:px-6">
          <ErrorBoundary key={location.pathname}>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
    </div>
    </CreateIssueProvider>
  )
}
