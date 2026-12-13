import { lazy, Suspense, type ComponentType } from 'react'
import { createBrowserRouter, Navigate } from 'react-router'
import { RouteErrorElement } from '@/components/common/ErrorBoundary'
import { FullPageSpinner } from '@/components/common/FullPageSpinner'
import { AppLayout } from '@/components/layout/AppLayout'
import type { RouteHandle } from '@/components/layout/Header'
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage'
import { LoginPage } from '@/features/auth/LoginPage'
import { RedirectIfAuthenticated, RequireAuth } from '@/features/auth/RequireAuth'
import { SetPasswordPage } from '@/features/auth/SetPasswordPage'
import { SignupPage } from '@/features/auth/SignupPage'
import { OnboardingPage } from '@/features/organizations/OnboardingPage'
import { WorkspaceProvider } from '@/features/organizations/WorkspaceProvider'

// Code-split the heavier views (charts, drag-and-drop).
function lazyPage(load: () => Promise<Record<string, unknown>>, name: string) {
  const Component = lazy(async () => ({ default: (await load())[name] as ComponentType }))
  return (
    <Suspense fallback={<div className="py-20"><FullPageSpinner /></div>}>
      <Component />
    </Suspense>
  )
}

const h = (title: string, extra: Omit<RouteHandle, 'title'> = {}): RouteHandle => ({ title, ...extra })

export const router = createBrowserRouter([
  { path: '/login', element: <RedirectIfAuthenticated><LoginPage /></RedirectIfAuthenticated> },
  { path: '/signup', element: <RedirectIfAuthenticated><SignupPage /></RedirectIfAuthenticated> },
  { path: '/forgot-password', element: <RedirectIfAuthenticated><ForgotPasswordPage /></RedirectIfAuthenticated> },
  { path: '/set-password', element: <SetPasswordPage /> },
  { path: '/onboarding', element: <RequireAuth><OnboardingPage /></RequireAuth> },
  {
    path: '/',
    element: <RequireAuth><WorkspaceProvider><AppLayout /></WorkspaceProvider></RequireAuth>,
    errorElement: <RouteErrorElement />,
    children: [
      { index: true, element: <Navigate to="/dashboard" replace /> },
      { path: 'dashboard', handle: h('Dashboard'), element: lazyPage(() => import('@/features/dashboard/DashboardPage'), 'DashboardPage') },
      { path: 'board', element: <Navigate to="/issues?view=board" replace /> },
      { path: 'my-issues', handle: h('My Issues'), element: lazyPage(() => import('@/features/issues/pages/IssuesPage'), 'MyIssuesPage') },
      { path: 'issues', handle: h('All Issues'), element: lazyPage(() => import('@/features/issues/pages/IssuesPage'), 'IssuesPage') },
      { path: 'issues/new', handle: h('New Issue', { section: 'Issues' }), element: lazyPage(() => import('@/features/issues/pages/CreateIssuePage'), 'CreateIssuePage') },
      { path: 'issues/:issueKey', handle: h('Issue details', { section: 'Issues' }), element: lazyPage(() => import('@/features/issues/pages/IssueDetailPage'), 'IssueDetailPage') },
      { path: 'issues/:issueKey/edit', handle: h('Edit issue', { section: 'Issues' }), element: lazyPage(() => import('@/features/issues/pages/EditIssuePage'), 'EditIssuePage') },
      { path: 'projects', handle: h('Projects'), element: lazyPage(() => import('@/features/projects/ProjectsPage'), 'ProjectsPage') },
      { path: 'team', handle: h('Team'), element: lazyPage(() => import('@/features/team/TeamPage'), 'TeamPage') },
      { path: 'profile', handle: h('Profile'), element: lazyPage(() => import('@/features/settings/ProfilePage'), 'ProfilePage') },
      { path: 'settings', element: <Navigate to="/settings/general" replace /> },
      { path: 'settings/general', handle: h('General Settings', { section: 'Settings' }), element: lazyPage(() => import('@/features/settings/GeneralSettingsPage'), 'GeneralSettingsPage') },
      { path: 'settings/workflow', handle: h('Workflow Settings', { section: 'Settings', projectScoped: true }),
        element: lazyPage(() => import('@/features/workflow/WorkflowSettingsPage'), 'WorkflowSettingsPage') },
      { path: 'settings/labels', handle: h('Labels & Priorities', { section: 'Settings', projectScoped: true }), element: lazyPage(() => import('@/features/settings/LabelsSettingsPage'), 'LabelsSettingsPage') },
      { path: 'settings/members', handle: h('Member Management', { section: 'Settings' }), element: lazyPage(() => import('@/features/team/MemberManagementPage'), 'MemberManagementPage') },
      { path: '*', handle: h('Not found'), element: <Navigate to="/dashboard" replace /> },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
])
