import {
  CircleUserRound, GitBranch, LayoutDashboard, ListTodo, FolderKanban, Settings, Tags, Users, UserCog, type LucideIcon,
} from 'lucide-react'
import type { OrgRole } from '@/types/domain'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  adminOnly?: boolean
}

export const MAIN_NAV: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/my-issues', label: 'My Issues', icon: CircleUserRound },
  { to: '/issues', label: 'All Issues', icon: ListTodo },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/team', label: 'Team', icon: Users },
]

export const SETTINGS_NAV: NavItem[] = [
  { to: '/settings/general', label: 'General Settings', icon: Settings },
  { to: '/settings/workflow', label: 'Workflow Settings', icon: GitBranch, adminOnly: true },
  { to: '/settings/labels', label: 'Labels & Priorities', icon: Tags },
  { to: '/settings/members', label: 'Member Management', icon: UserCog, adminOnly: true },
]

export function visibleItems(items: NavItem[], role: OrgRole) {
  return items.filter((i) => !i.adminOnly || role === 'admin')
}
