import { ChevronRight, LogOut, Menu, UserRound } from 'lucide-react'
import { useState } from 'react'
import { Link, useMatches, useNavigate } from 'react-router'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { useAuth } from '@/features/auth/AuthProvider'
import { displayName } from '@/features/issues/format'
import { NotificationsMenu } from '@/features/notifications/NotificationsMenu'
import { useMemberMap } from '@/features/organizations/api'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { ProjectSelector } from '@/features/projects/ProjectSelector'
import { SidebarContent } from './Sidebar'

export interface RouteHandle {
  title: string
  section?: string
  projectScoped?: boolean
}

export function Header() {
  const matches = useMatches()
  const handle = [...matches].reverse().find((m) => (m.handle as RouteHandle | undefined)?.title)?.handle as RouteHandle | undefined
  const { user, signOut } = useAuth()
  const { organization, project } = useWorkspace()
  const { map } = useMemberMap(organization.id)
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)
  const me = user ? map.get(user.id)?.profile : undefined
  const meProfile = me ?? (user ? { id: user.id, email: user.email ?? '', full_name: '', avatar_url: null } : null)

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80 lg:px-6">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
        <Menu />
      </Button>
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">Workspace navigation</SheetDescription>
          <SidebarContent onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="min-w-0 flex-1">
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1 text-xs text-muted-foreground sm:flex">
          <span className="truncate">{organization.name}</span>
          {handle?.projectScoped && project && (
            <>
              <ChevronRight className="size-3" aria-hidden />
              <span className="truncate">{project.name}</span>
            </>
          )}
          {handle?.section && (
            <>
              <ChevronRight className="size-3" aria-hidden />
              <span>{handle.section}</span>
            </>
          )}
        </nav>
        <h1 className="truncate text-sm font-semibold sm:text-base">{handle?.title ?? 'QA Issue Tracker'}</h1>
      </div>

      <ProjectSelector className="hidden md:flex" />
      <NotificationsMenu />
      <DropdownMenu>
        <DropdownMenuTrigger className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Account menu">
          <UserAvatar profile={meProfile} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="font-normal">
            <span className="block truncate text-sm font-medium">{displayName(meProfile)}</span>
            <span className="block truncate text-xs text-muted-foreground">{user?.email}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link to="/profile"><UserRound aria-hidden /> Profile</Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={async () => {
              await signOut()
              navigate('/login', { replace: true })
            }}
          >
            <LogOut aria-hidden /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  )
}
