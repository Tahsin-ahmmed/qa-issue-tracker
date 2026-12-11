import { useQueryClient } from '@tanstack/react-query'
import { FolderPlus, Link2, Paperclip, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState, NoAccess } from '@/components/common/States'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { addEvidenceLink, uploadEvidence } from '@/features/attachments/api'
import { filesFromDataTransfer, hasPlainText } from '@/features/attachments/clipboard'
import { AddLinkDialog } from '@/features/attachments/AttachmentsPanel'
import { ACCEPT_ATTRIBUTE, linkSource, validateUpload, type EvidenceLinkValues } from '@/features/attachments/validation'
import { useMemberMap } from '@/features/organizations/api'
import { useWorkspace } from '@/features/organizations/WorkspaceProvider'
import { useProjectMembers } from '@/features/projects/api'
import { useLabels } from '@/features/projects/labels-api'
import { toUserMessage } from '@/lib/errors'
import { canCreateIssue } from '@/lib/permissions'
import { qk } from '@/lib/query-keys'
import { useCreateIssue } from '../api'
import { assignableMembers } from '../components/AssigneeSelect'
import { IssueForm } from '../components/IssueForm'
import { formatBytes, formatIssueKey } from '../format'

export function CreateIssuePage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { organization, role, projects, project: currentProject, setProject } = useWorkspace()
  const creatable = projects.filter((p) => canCreateIssue(role, p))
  const project = creatable.find((p) => p.id === currentProject?.id) ?? creatable[0] ?? null
  const { data: members = [] } = useMemberMap(organization.id)
  const { data: projectMembers = [] } = useProjectMembers(project?.members_only ? project.id : null)
  const { data: labels = [] } = useLabels(project?.id)
  const create = useCreateIssue()
  const fileInput = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>([])
  const [links, setLinks] = useState<EvidenceLinkValues[]>([])
  const [linkOpen, setLinkOpen] = useState(false)
  const [status, setStatus] = useState<string | null>(null)

  if (projects.length === 0) {
    return (
      <EmptyState icon={FolderPlus} title="No projects yet" description="Issues belong to a project. Create a project first."
        action={<Button asChild><Link to="/projects">Go to projects</Link></Button>} />
    )
  }
  if (!project) return <NoAccess message="You are not allowed to create issues in any active project." />

  const addFiles = (list: FileList | File[] | null) => {
    for (const file of Array.from(list ?? [])) {
      const check = validateUpload(file)
      if (!check.ok) toast.error(check.reason)
      else setFiles((prev) => [...prev, file])
    }
  }

  return (
    <div className="mx-auto max-w-6xl" onPaste={(e) => {
      const pasted = filesFromDataTransfer(e.clipboardData)
      if (pasted.length === 0) return
      if (!hasPlainText(e.clipboardData)) e.preventDefault()
      addFiles(pasted)
    }}>
      <PageHeader
        title="Report a bug"
        description="Describe the problem clearly so it can be reproduced."
        actions={
          <Select value={project.id} onValueChange={setProject}>
            <SelectTrigger className="w-[240px]" aria-label="Project"><SelectValue /></SelectTrigger>
            <SelectContent>
              {creatable.map((p) => <SelectItem key={p.id} value={p.id}><span className="font-mono text-xs text-muted-foreground">{p.key}</span> {p.name}</SelectItem>)}
            </SelectContent>
          </Select>
        }
      />
      <IssueForm
        key={project.id}
        members={assignableMembers(members, project, projectMembers)}
        labels={labels}
        submitLabel={status ?? 'Create issue'}
        onCancel={() => navigate(-1)}
        onSubmit={async (values) => {
          try {
            const issue = await create.mutateAsync({ projectId: project.id, values })
            const key = formatIssueKey(project.key, issue.number)
            let failures = 0
            for (const [i, file] of files.entries()) {
              setStatus(`Uploading ${i + 1}/${files.length}…`)
              try {
                await uploadEvidence(issue, file)
              } catch (error) {
                failures++
                toast.error(toUserMessage(error))
              }
            }
            for (const link of links) {
              try {
                await addEvidenceLink(issue.id, link)
              } catch (error) {
                failures++
                toast.error(toUserMessage(error))
              }
            }
            queryClient.invalidateQueries({ queryKey: qk.attachments(issue.id) })
            toast.success(`${key} created${failures ? ` (${failures} attachment${failures > 1 ? 's' : ''} failed)` : ''}`)
            navigate(`/issues/${key}`)
          } catch (error) {
            toast.error(toUserMessage(error))
          } finally {
            setStatus(null)
          }
        }}
        extra={
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base"><Paperclip className="size-4" aria-hidden /> Evidence</CardTitle>
              <CardAction className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setLinkOpen(true)}><Link2 /> Add link</Button>
                <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}><Upload /> Attach files</Button>
                <input ref={fileInput} type="file" multiple accept={ACCEPT_ATTRIBUTE} className="hidden" aria-label="Attach files"
                  onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
              </CardAction>
            </CardHeader>
            <CardContent>
              {files.length === 0 && links.length === 0 ? (
                <p className="text-sm text-muted-foreground">Screenshots and recordings (PNG, JPG, WEBP, MP4, WEBM, max 25 MB) are uploaded after the issue is created. Tip: paste screenshots with Ctrl+V. Share larger recordings as links.</p>
              ) : (
                <ul className="divide-y rounded-md border text-sm">
                  {files.map((f, i) => (
                    <li key={`f-${i}`} className="flex items-center gap-2 px-3 py-2">
                      <Paperclip className="size-4 text-muted-foreground" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{f.name}</span>
                      <span className="text-xs text-muted-foreground">{formatBytes(f.size)}</span>
                      <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove ${f.name}`}
                        onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))}><Trash2 /></Button>
                    </li>
                  ))}
                  {links.map((l, i) => (
                    <li key={`l-${i}`} className="flex items-center gap-2 px-3 py-2">
                      <Link2 className="size-4 text-muted-foreground" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{l.title || l.url}</span>
                      <span className="text-xs text-muted-foreground">{linkSource(l.url)}</span>
                      <Button type="button" variant="ghost" size="icon-xs" aria-label="Remove link"
                        onClick={() => setLinks((prev) => prev.filter((_, j) => j !== i))}><Trash2 /></Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
            <AddLinkDialog open={linkOpen} onOpenChange={setLinkOpen} onSubmit={async (v) => {
              setLinks((prev) => [...prev, v])
              setLinkOpen(false)
            }} />
          </Card>
        }
      />
    </div>
  )
}
