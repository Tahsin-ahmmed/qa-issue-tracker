import { Link2, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { toUserMessage } from '@/lib/errors'
import type { RelationType } from '@/types/domain'
import { useAddRelation, useIssueRelations, useIssueSearch, useRemoveRelation } from '../api'
import { StageBadge } from './Badges'

const OUTGOING: Record<RelationType, string> = { relates_to: 'Relates to', blocks: 'Blocks', duplicates: 'Duplicates' }
const INCOMING: Record<RelationType, string> = { relates_to: 'Relates to', blocks: 'Blocked by', duplicates: 'Duplicated by' }

export function RelatedIssues({ issueId, projectId, canEdit }: { issueId: string; projectId: string; canEdit: boolean }) {
  const { data: relations = [] } = useIssueRelations(issueId)
  const add = useAddRelation(issueId)
  const remove = useRemoveRelation(issueId)
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [type, setType] = useState<RelationType>('relates_to')
  const results = useIssueSearch(projectId, search, issueId)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Link2 className="size-4" aria-hidden /> Linked issues</CardTitle>
        {canEdit && (
          <CardAction>
            <Popover open={open} onOpenChange={setOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm"><Plus /> Link issue</Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 p-0">
                <div className="border-b p-2">
                  <Select value={type} onValueChange={(v) => setType(v as RelationType)}>
                    <SelectTrigger className="h-8 w-full" aria-label="Relation type"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {(Object.keys(OUTGOING) as RelationType[]).map((t) => <SelectItem key={t} value={t}>{OUTGOING[t]}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <Command shouldFilter={false}>
                  <CommandInput placeholder="Search by key or title…" value={search} onValueChange={setSearch} />
                  <CommandList>
                    <CommandEmpty>{search ? (results.isFetching ? 'Searching…' : 'No matching issues.') : 'Type to search this project.'}</CommandEmpty>
                    <CommandGroup>
                      {(results.data ?? []).map((r) => (
                        <CommandItem key={r.id} value={r.id} onSelect={async () => {
                          try {
                            await add.mutateAsync({ targetId: r.id, type })
                            setOpen(false)
                            setSearch('')
                          } catch (error) {
                            toast.error(toUserMessage(error))
                          }
                        }}>
                          <span className="font-mono text-xs text-muted-foreground">{r.issue_key}</span>
                          <span className="truncate">{r.title}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {relations.length === 0 ? (
          <p className="text-sm text-muted-foreground">No linked issues.</p>
        ) : (
          <ul className="divide-y">
            {relations.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="w-24 shrink-0 text-xs text-muted-foreground">
                  {r.direction === 'outgoing' ? OUTGOING[r.relation_type] : INCOMING[r.relation_type]}
                </span>
                <Link to={`/issues/${r.other.issue_key}`} className="font-mono text-xs text-primary hover:underline">{r.other.issue_key}</Link>
                <span className="min-w-0 flex-1 truncate">{r.other.title}</span>
                <StageBadge name={r.other.stage_name} color={r.other.stage_color} className="hidden sm:inline-flex" />
                {canEdit && (
                  <Button variant="ghost" size="icon-xs" aria-label="Remove link"
                    onClick={() => remove.mutate(r.id, { onError: (e) => toast.error(toUserMessage(e)) })}><X /></Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
