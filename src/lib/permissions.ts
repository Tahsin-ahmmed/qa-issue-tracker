import type { Issue, OrgRole, Project } from '@/types/domain'

/**
 * UI-side permission helpers. These only decide what to *show*; the database
 * (RLS + RPC checks) is the authority and re-validates every operation.
 * Keep these in sync with supabase/migrations.
 */
export const ROLE_LABELS: Record<OrgRole, string> = {
  admin: 'Admin',
  qa: 'QA Engineer',
  developer: 'Developer',
}

export const ROLE_DESCRIPTIONS: Record<OrgRole, string> = {
  admin: 'Manages the organization, members, projects, workflow and labels.',
  qa: 'Reports issues, assigns developers and performs QA verification.',
  developer: 'Works on assigned issues and submits them for QA.',
}

type Role = OrgRole | null | undefined

export const isAdmin = (role: Role) => role === 'admin'

export const canManageOrganization = isAdmin
export const canManageMembers = isAdmin
export const canManageProjects = isAdmin
export const canConfigureWorkflow = isAdmin
export const canManageLabels = isAdmin

export function canCreateIssue(role: Role, project: Pick<Project, 'status' | 'allow_developer_create_issues'> | null | undefined) {
  if (!role || !project || project.status !== 'active') return false
  if (role === 'developer') return project.allow_developer_create_issues
  return true
}

/** Mirrors public.can_edit_issue(). */
export function canEditIssue(role: Role, issue: Pick<Issue, 'assignee_id' | 'reporter_id' | 'archived_at'>, userId: string | null | undefined) {
  if (!role || !userId || issue.archived_at) return false
  if (role === 'admin' || role === 'qa') return true
  return issue.assignee_id === userId || issue.reporter_id === userId
}

/** Mirrors public.set_issue_archived(). */
export function canArchiveIssue(role: Role, issue: Pick<Issue, 'reporter_id'>, userId: string | null | undefined) {
  if (!role || !userId) return false
  return role === 'admin' || role === 'qa' || issue.reporter_id === userId
}

export function canDeleteComment(role: Role, authorId: string | null, userId: string | null | undefined) {
  return Boolean(userId) && (authorId === userId || role === 'admin')
}

export function canDeleteAttachment(role: Role, uploaderId: string | null, userId: string | null | undefined) {
  return Boolean(userId) && (uploaderId === userId || role === 'admin')
}
