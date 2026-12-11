import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { Navigate } from 'react-router'
import { FullPageSpinner } from '@/components/common/FullPageSpinner'
import { ErrorState } from '@/components/common/States'
import { useProjects } from '@/features/projects/api'
import { local } from '@/lib/storage'
import type { Organization, OrgMembership, OrgRole, Project } from '@/types/domain'
import { useMyOrganizations } from './api'

const ORG_KEY = 'qa.currentOrg'
const PROJECT_KEY = 'qa.currentProjectByOrg'

interface WorkspaceState {
  memberships: OrgMembership[]
  organization: Organization
  role: OrgRole
  projects: Project[]
  projectsLoading: boolean
  /** Current project, or null when the organization has no projects yet. */
  project: Project | null
  setOrganization: (orgId: string) => void
  setProject: (projectId: string) => void
}

const WorkspaceContext = createContext<WorkspaceState | null>(null)

function readProjectMap(): Record<string, string> {
  try {
    const parsed = JSON.parse(local.get(PROJECT_KEY) ?? '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const orgs = useMyOrganizations()
  const [orgId, setOrgId] = useState<string | null>(() => local.get(ORG_KEY))
  const [projectMap, setProjectMap] = useState<Record<string, string>>(readProjectMap)

  const memberships = useMemo(() => orgs.data ?? [], [orgs.data])
  const current = memberships.find((m) => m.organization.id === orgId) ?? memberships[0] ?? null
  const projectsQuery = useProjects(current?.organization.id)
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data])

  const savedProjectId = current ? projectMap[current.organization.id] : undefined
  const project =
    projects.find((p) => p.id === savedProjectId) ??
    projects.find((p) => p.status === 'active') ??
    projects[0] ??
    null

  const setOrganization = useCallback((id: string) => {
    setOrgId(id)
    local.set(ORG_KEY, id)
  }, [])

  const setProject = useCallback(
    (projectId: string) => {
      if (!current) return
      setProjectMap((prev) => {
        const next = { ...prev, [current.organization.id]: projectId }
        local.set(PROJECT_KEY, JSON.stringify(next))
        return next
      })
    },
    [current],
  )

  const value = useMemo<WorkspaceState | null>(
    () =>
      current
        ? {
            memberships,
            organization: current.organization,
            role: current.role,
            projects,
            projectsLoading: projectsQuery.isLoading,
            project,
            setOrganization,
            setProject,
          }
        : null,
    [current, memberships, projects, projectsQuery.isLoading, project, setOrganization, setProject],
  )

  if (orgs.isLoading) return <FullPageSpinner label="Loading workspace…" />
  if (orgs.isError) {
    return (
      <div className="flex min-h-svh items-center justify-center p-6">
        <ErrorState error={orgs.error} onRetry={() => orgs.refetch()} />
      </div>
    )
  }
  if (!value) return <Navigate to="/onboarding" replace />

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
}

export function useWorkspace(): WorkspaceState {
  const ctx = useContext(WorkspaceContext)
  if (!ctx) throw new Error('useWorkspace must be used inside <WorkspaceProvider>')
  return ctx
}
