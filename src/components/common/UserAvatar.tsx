import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { displayName, initials } from '@/features/issues/format'
import { cn } from '@/lib/utils'
import type { Profile } from '@/types/domain'

const PALETTE = ['bg-blue-100 text-blue-700', 'bg-emerald-100 text-emerald-700', 'bg-amber-100 text-amber-800',
  'bg-violet-100 text-violet-700', 'bg-rose-100 text-rose-700', 'bg-cyan-100 text-cyan-800', 'bg-slate-200 text-slate-700']

function colorFor(id: string) {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0
  return PALETTE[Math.abs(hash) % PALETTE.length]
}

export function UserAvatar({ profile, className, size = 'md' }: {
  profile: Pick<Profile, 'id' | 'full_name' | 'email' | 'avatar_url'> | null | undefined
  className?: string
  size?: 'sm' | 'md' | 'lg'
}) {
  const sizes = { sm: 'size-6 text-[10px]', md: 'size-8 text-xs', lg: 'size-10 text-sm' }
  const name = displayName(profile)
  return (
    <Avatar className={cn(sizes[size], className)} title={name}>
      {profile?.avatar_url && <AvatarImage src={profile.avatar_url} alt="" />}
      <AvatarFallback className={cn('font-medium', profile ? colorFor(profile.id) : 'bg-muted text-muted-foreground')}>
        {profile ? initials(name) : '?'}
      </AvatarFallback>
    </Avatar>
  )
}

export function UserLabel({ profile, fallback = 'Unassigned', size = 'sm' }: {
  profile: Pick<Profile, 'id' | 'full_name' | 'email' | 'avatar_url'> | null | undefined
  fallback?: string
  size?: 'sm' | 'md'
}) {
  if (!profile) return <span className="text-muted-foreground">{fallback}</span>
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <UserAvatar profile={profile} size={size} />
      <span className="truncate">{displayName(profile)}</span>
    </span>
  )
}
