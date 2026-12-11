import { Bug, SquarePen } from 'lucide-react'
import { NavLink } from 'react-router'
import { Button } from '@/components/ui/button'
import { useOpenCreateIssue } from '@/features/issues/CreateIssueProvider'
import { OrgSwitcher } from '@/features/organizations/OrgSwitcher'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { canCreateIssue } from '@/lib/permissions'
import { cn } from '@/lib/utils'
import { MAIN_NAV, SETTINGS_NAV, visibleItems, type NavItem } from './nav'

function NavSection({ title, items, onNavigate }: { title: string; items: NavItem[]; onNavigate?: () => void }) {
  return (
    <div>
      <p className="px-3 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</p>
      <ul className="space-y-0.5">
        {items.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-sidebar-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
                  isActive && 'bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent',
                )
              }
            >
              <item.icon className="size-4" aria-hidden />
              {item.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { role, projects } = useWorkspace()
  const openCreateIssue = useOpenCreateIssue()
  const allowCreate = projects.some((p) => canCreateIssue(role, p))
  return (
    <div className="flex h-full flex-col gap-5 p-3">
      <div className="flex items-center gap-2 px-2 pt-1 text-sm font-semibold">
        <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <Bug className="size-4" aria-hidden />
        </span>
        QA Issue Tracker
      </div>
      <div>
        <p className="px-1 pb-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">Workspace</p>
        <OrgSwitcher />
      </div>
      {allowCreate && (
        <Button className="justify-start" onClick={() => { onNavigate?.(); openCreateIssue() }} title="New issue (C)">
          <SquarePen /> New issue
          <kbd className="ml-auto rounded border border-primary-foreground/30 px-1.5 text-[10px] font-medium">C</kbd>
        </Button>
      )}
      <nav aria-label="Main" className="flex flex-1 flex-col gap-5 overflow-y-auto">
        <NavSection title="Main" items={MAIN_NAV} onNavigate={onNavigate} />
        <NavSection title="Settings" items={visibleItems(SETTINGS_NAV, role)} onNavigate={onNavigate} />
      </nav>
    </div>
  )
}

export function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-svh w-64 shrink-0 border-r bg-sidebar lg:block">
      <SidebarContent />
    </aside>
  )
}
